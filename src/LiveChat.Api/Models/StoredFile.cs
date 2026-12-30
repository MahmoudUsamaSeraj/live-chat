namespace LiveChat.Api.Models;

public class StoredFile
{
    public int Id { get; set; }
    public int MessageId { get; set; }
    public required string OriginalName { get; set; }

    /// <summary>Generated name on disk; never derived from the uploaded name.</summary>
    public required string StoredName { get; set; }

    public required string ContentType { get; set; }
    public long Size { get; set; }

    /// <summary>Only set for voice recordings.</summary>
    public double? DurationSeconds { get; set; }
}
