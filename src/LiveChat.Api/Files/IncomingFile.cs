namespace LiveChat.Api.Files;

/// <summary>An upload that has not been checked yet.</summary>
/// <param name="IsVoice">True when it was sent as a voice recording and not as an attachment.</param>
public record IncomingFile(string Name, byte[] Content, bool IsVoice);
