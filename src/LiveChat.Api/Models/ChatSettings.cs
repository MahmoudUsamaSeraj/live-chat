namespace LiveChat.Api.Models;

/// <summary>Limits that the admin sets for visitors. The table holds a single row.</summary>
public class ChatSettings
{
    public const int SingletonId = 1;

    public int Id { get; set; } = SingletonId;
    public int MaxMessageCharacters { get; set; } = 500;
    public double MaxVoiceMinutes { get; set; } = 2;
}
