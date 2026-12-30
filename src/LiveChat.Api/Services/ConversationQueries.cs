using LiveChat.Api.Contracts;
using LiveChat.Api.Data;
using LiveChat.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Services;

/// <summary>Reads conversations for display.</summary>
public class ConversationQueries(LiveChatDbContext db, PresenceTracker presence, TimeProvider clock)
{
    private const int MaxPreviewLength = 100;

    /// <summary>Every active conversation, and those that ended in the last 24 hours.</summary>
    public async Task<IReadOnlyList<ConversationSummaryDto>> ListAsync()
    {
        var recently = clock.GetUtcNow().UtcDateTime.AddDays(-1);
        return await SummariseAsync(db.Conversations
            .Where(c => c.Status == ConversationStatus.Open || c.ClosedAt >= recently));
    }

    public async Task<ConversationSummaryDto> GetSummaryAsync(int conversationId) =>
        (await SummariseAsync(db.Conversations.Where(c => c.Id == conversationId))).Single();

    public async Task<IReadOnlyList<MessageDto>> GetMessagesAsync(int conversationId)
    {
        var messages = await db.Messages.AsNoTracking()
            .Include(m => m.File)
            .Where(m => m.ConversationId == conversationId)
            .OrderBy(m => m.Id)
            .ToListAsync();
        return messages.Select(MessageDto.From).ToList();
    }

    private async Task<IReadOnlyList<ConversationSummaryDto>> SummariseAsync(IQueryable<Conversation> query)
    {
        var rows = await query.AsNoTracking()
            .Select(c => new
            {
                Conversation = c,
                LastMessage = c.Messages.OrderByDescending(m => m.Id).FirstOrDefault(),
                Unread = c.Messages.Count(m => m.Sender == MessageSender.Visitor && m.SeenAt == null),
            })
            .ToListAsync();

        return rows.Select(row => new ConversationSummaryDto(
            row.Conversation.Id,
            row.Conversation.VisitorName,
            presence.IsOnline(row.Conversation.Id),
            row.Conversation.Status,
            row.Conversation.CloseReason,
            row.Conversation.CreatedAt,
            row.LastMessage is { } last
                ? new LastMessageDto(last.Sender, last.Kind, Preview(last.Text), last.SentAt)
                : null,
            row.Unread)).ToList();
    }

    private static string? Preview(string? text) =>
        text?.Length > MaxPreviewLength ? text[..MaxPreviewLength] : text;
}
