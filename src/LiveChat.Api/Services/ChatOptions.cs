using System.ComponentModel.DataAnnotations;

namespace LiveChat.Api.Services;

/// <summary>The "Chat" section of the configuration.</summary>
public class ChatOptions
{
    [Range(1, 86_400)]
    public int NoResponseTimeoutSeconds { get; set; } = 60;

    [Range(1, 100)]
    public int MaxFileSizeMb { get; set; } = 10;

    /// <summary>Relative paths start at the content root, which is not served to browsers.</summary>
    [Required]
    public string UploadsPath { get; set; } = "App_Data/uploads";

    public TimeSpan NoResponseTimeout => TimeSpan.FromSeconds(NoResponseTimeoutSeconds);

    public long MaxFileSizeBytes => MaxFileSizeMb * 1024L * 1024L;
}
