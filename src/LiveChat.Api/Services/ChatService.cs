using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Files;
using LiveChat.Api.Models;
using LiveChat.Api.Security;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace LiveChat.Api.Services;

/// <summary>All the rules of a conversation: opening, sending, seen flags, the no-response timeout and closing.</summary>
public class ChatService(
    LiveChatDbContext db,
    ConversationLocks locks,
    ConversationQueries conversations,
    SettingsService settings,
    ChatNotifier notifier,
    FileStorage storage,
    TimeProvider clock,
    IOptions<ChatOptions> options)
{
    public const string NoResponseMessage =
        "The chat will be terminated because we have not received a response from you.";

    public const int MaxNameLength = 60;

    /// <summary>Technical cap for everyone. The limit that the admin sets for visitors is much lower.</summary>
    public const int HardTextLimit = 20_000;

    private DateTime Now => clock.GetUtcNow().UtcDateTime;

    public async Task<(string Token, Conversation Conversation)> StartAsync(string? name)
    {
        name = name?.Trim();
        if (string.IsNullOrEmpty(name) || name.Length > MaxNameLength)
        {
            throw new ChatException("invalidName", $"Enter a name of up to {MaxNameLength} characters.");
        }

        var token = VisitorToken.Create();
        var conversation = new Conversation
        {
            VisitorName = name,
            TokenHash = VisitorToken.Hash(token),
            CreatedAt = Now,
        };
        db.Conversations.Add(conversation);
        await db.SaveChangesAsync();

        await NotifyConversationChangedAsync(conversation.Id);
        return (token, conversation);
    }

    public async Task<MessageDto> SendTextAsync(
        int conversationId, MessageSender sender, Guid clientMessageId, string? text)
    {
        if (string.IsNullOrWhiteSpace(text))
        {
            throw new ChatException("emptyMessage", "Write a message first.");
        }

        var limit = sender == MessageSender.Visitor
            ? (await settings.GetAsync()).MaxMessageCharacters
            : HardTextLimit;
        if (text.Length > limit)
        {
            throw new ChatException("messageTooLong", $"Messages can have up to {limit} characters.");
        }

        return await SendAsync(conversationId, sender, clientMessageId, new Message
        {
            Kind = MessageKind.Text,
            Text = text,
        });
    }

    public async Task<MessageDto> SendFileAsync(
        int conversationId, MessageSender sender, Guid clientMessageId, IncomingFile file)
    {
        var maxVoiceLength = sender == MessageSender.Visitor
            ? TimeSpan.FromMinutes((await settings.GetAsync()).MaxVoiceMinutes)
            : (TimeSpan?)null;
        var accepted = FileValidator.Validate(file, options.Value.MaxFileSizeBytes, maxVoiceLength);

        var storedName = await storage.SaveAsync(file.Content);
        try
        {
            var message = await SendAsync(conversationId, sender, clientMessageId, new Message
            {
                Kind = accepted.Kind,
                File = new StoredFile
                {
                    OriginalName = accepted.Name,
                    StoredName = storedName,
                    ContentType = accepted.ContentType,
                    Size = file.Content.Length,
                    DurationSeconds = accepted.Duration?.TotalSeconds,
                },
            });

            // A retry returns the message from the first attempt, which has its own copy of the file.
            if (!await db.Files.AnyAsync(f => f.StoredName == storedName))
            {
                storage.Delete(storedName);
            }

            return message;
        }
        catch
        {
            storage.Delete(storedName);
            throw;
        }
    }

    private async Task<MessageDto> SendAsync(
        int conversationId, MessageSender sender, Guid clientMessageId, Message message)
    {
        if (clientMessageId == Guid.Empty)
        {
            throw new ChatException("invalidRequest", "The message has no id.");
        }

        using var _ = await locks.AcquireAsync(conversationId);

        var earlier = await db.Messages.AsNoTracking().Include(m => m.File).SingleOrDefaultAsync(m =>
            m.ConversationId == conversationId && m.Sender == sender && m.ClientMessageId == clientMessageId);
        if (earlier is not null)
        {
            return MessageDto.From(earlier);
        }

        var conversation = await LoadOpenAsync(conversationId);
        message.ConversationId = conversationId;
        message.Sender = sender;
        message.ClientMessageId = clientMessageId;
        message.SentAt = Now;
        db.Messages.Add(message);

        // The countdown runs only while the admin is waiting for the visitor.
        conversation.ReplyDeadline = sender == MessageSender.Admin ? Now + options.Value.NoResponseTimeout : null;
        await db.SaveChangesAsync();

        var dto = MessageDto.From(message);
        await notifier.MessageSentAsync(dto);
        await NotifyConversationChangedAsync(conversationId);
        return dto;
    }

    /// <summary>
    /// Restarts a running countdown. The user page calls this while the visitor records or uploads,
    /// because that is a response in progress and can take longer than the timeout.
    /// </summary>
    public async Task ExtendDeadlineAsync(int conversationId)
    {
        using var _ = await locks.AcquireAsync(conversationId);
        var conversation = await db.Conversations.SingleAsync(c => c.Id == conversationId);
        if (conversation is { Status: ConversationStatus.Open, ReplyDeadline: not null })
        {
            conversation.ReplyDeadline = Now + options.Value.NoResponseTimeout;
            await db.SaveChangesAsync();
        }
    }

    /// <summary>Marks what the other side sent as seen, up to and including the last message the reader has on screen.</summary>
    public async Task MarkSeenAsync(int conversationId, MessageSender reader, int lastMessageId)
    {
        using var _ = await locks.AcquireAsync(conversationId);

        var author = reader == MessageSender.Admin ? MessageSender.Visitor : MessageSender.Admin;
        var unseen = await db.Messages
            .Where(m => m.ConversationId == conversationId
                && m.Sender == author && m.SeenAt == null && m.Id <= lastMessageId)
            .ToListAsync();
        if (unseen.Count == 0)
        {
            return;
        }

        var seenAt = Now;
        unseen.ForEach(m => m.SeenAt = seenAt);
        await db.SaveChangesAsync();

        await notifier.MessagesSeenAsync(new MessagesSeenDto(conversationId, unseen.Select(m => m.Id).ToList(), seenAt));
        await NotifyConversationChangedAsync(conversationId);
    }

    public async Task CloseByAdminAsync(int conversationId)
    {
        using var _ = await locks.AcquireAsync(conversationId);
        var conversation = await LoadOpenAsync(conversationId);
        await CloseAsync(conversation, CloseReason.ClosedByAdmin);
    }

    /// <summary>Ends every chat whose visitor has not replied in time.</summary>
    public async Task CloseOverdueAsync()
    {
        var overdue = await db.Conversations
            .Where(c => c.Status == ConversationStatus.Open && c.ReplyDeadline <= Now)
            .Select(c => c.Id)
            .ToListAsync();

        foreach (var id in overdue)
        {
            using var _ = await locks.AcquireAsync(id);

            // Look again now that we hold the lock: a reply may have arrived in the meantime.
            db.ChangeTracker.Clear();
            var conversation = await db.Conversations.SingleAsync(c => c.Id == id);
            if (conversation.Status != ConversationStatus.Open
                || conversation.ReplyDeadline is not { } deadline || deadline > Now)
            {
                continue;
            }

            var message = new Message
            {
                ConversationId = id,
                Sender = MessageSender.System,
                Kind = MessageKind.Text,
                Text = NoResponseMessage,
                ClientMessageId = Guid.NewGuid(),
                SentAt = Now,
            };
            db.Messages.Add(message);
            await CloseAsync(conversation, CloseReason.NoResponse, message);
        }
    }

    /// <summary>Saves the closed state together with the final message, if there is one.</summary>
    private async Task CloseAsync(Conversation conversation, CloseReason reason, Message? finalMessage = null)
    {
        conversation.Status = ConversationStatus.Closed;
        conversation.CloseReason = reason;
        conversation.ClosedAt = Now;
        conversation.ReplyDeadline = null;
        await db.SaveChangesAsync();

        if (finalMessage is not null)
        {
            await notifier.MessageSentAsync(MessageDto.From(finalMessage));
        }

        await notifier.ChatClosedAsync(conversation.Id, reason);
        await NotifyConversationChangedAsync(conversation.Id);
    }

    private async Task<Conversation> LoadOpenAsync(int conversationId)
    {
        var conversation = await db.Conversations.SingleOrDefaultAsync(c => c.Id == conversationId)
            ?? throw new ChatException("notFound", "This chat does not exist.");
        return conversation.Status == ConversationStatus.Open
            ? conversation
            : throw new ChatException("chatClosed", "This chat has been closed.");
    }

    public async Task NotifyConversationChangedAsync(int conversationId) =>
        await notifier.ConversationChangedAsync(await conversations.GetSummaryAsync(conversationId));
}
