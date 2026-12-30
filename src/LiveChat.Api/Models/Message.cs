namespace LiveChat.Api.Models;

public class Message
{
    public int Id { get; set; }
    public int ConversationId { get; set; }
    public MessageSender Sender { get; set; }
    public MessageKind Kind { get; set; }
    public string? Text { get; set; }
    public StoredFile? File { get; set; }

    /// <summary>Chosen by the sending client, so that a retry does not create a second message.</summary>
    public Guid ClientMessageId { get; set; }

    public DateTime SentAt { get; set; }
    public DateTime? SeenAt { get; set; }
}
