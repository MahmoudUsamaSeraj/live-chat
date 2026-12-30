namespace LiveChat.Api.Models;

public class Conversation
{
    public int Id { get; set; }
    public required string VisitorName { get; set; }

    /// <summary>SHA-256 of the visitor's session token. The token itself is never stored.</summary>
    public required string TokenHash { get; set; }

    public ConversationStatus Status { get; set; } = ConversationStatus.Open;
    public CloseReason? CloseReason { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime? ClosedAt { get; set; }

    /// <summary>
    /// When the chat ends unless the visitor replies. Null while the visitor is the one waiting.
    /// Kept in the database so that a server restart does not lose it.
    /// </summary>
    public DateTime? ReplyDeadline { get; set; }

    public List<Message> Messages { get; } = [];
}
