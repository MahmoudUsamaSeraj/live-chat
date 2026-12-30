using LiveChat.Api.Models;

namespace LiveChat.Api.Contracts;

public record FileDto(int Id, string Name, string ContentType, long Size, double? DurationSeconds);

public record MessageDto(
    int Id,
    int ConversationId,
    MessageSender Sender,
    MessageKind Kind,
    string? Text,
    FileDto? File,
    Guid ClientMessageId,
    DateTime SentAt,
    DateTime? SeenAt)
{
    public static MessageDto From(Message message) => new(
        message.Id,
        message.ConversationId,
        message.Sender,
        message.Kind,
        message.Text,
        message.File is { } file
            ? new FileDto(file.Id, file.OriginalName, file.ContentType, file.Size, file.DurationSeconds)
            : null,
        message.ClientMessageId,
        message.SentAt,
        message.SeenAt);
}

/// <summary>One row in the admin's list of users.</summary>
public record ConversationSummaryDto(
    int Id,
    string VisitorName,
    bool IsOnline,
    ConversationStatus Status,
    CloseReason? CloseReason,
    DateTime CreatedAt,
    LastMessageDto? LastMessage,
    int UnreadCount);

public record LastMessageDto(MessageSender Sender, MessageKind Kind, string? Text, DateTime SentAt);

/// <summary>Everything the user page needs to show a chat after opening or refreshing it.</summary>
public record VisitorChatDto(
    string VisitorName,
    ConversationStatus Status,
    CloseReason? CloseReason,
    VisitorLimitsDto Limits,
    IReadOnlyList<MessageDto> Messages);

public record VisitorLimitsDto(int MaxMessageCharacters, double MaxVoiceMinutes, int MaxFileSizeMb);

public record SettingsDto(int MaxMessageCharacters, double MaxVoiceMinutes);

public record MessagesSeenDto(int ConversationId, IReadOnlyList<int> MessageIds, DateTime SeenAt);

/// <summary>Outcome of a send. Exactly one of the two values is set.</summary>
public record SendResult(MessageDto? Message, ErrorDto? Error);

public record ErrorDto(string Code, string Message);

public record StartChatRequest(string? Name);

public record StartChatResponse(string Token, VisitorChatDto Chat);

public record LoginRequest(string? Username, string? Password);

public record AdminDto(string Username, int MaxFileSizeMb);
