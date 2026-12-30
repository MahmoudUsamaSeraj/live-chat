using LiveChat.Api.Contracts;

namespace LiveChat.Api.Services;

/// <summary>A request that breaks a chat rule. The message is shown to the person who made it.</summary>
public class ChatException(string code, string message) : Exception(message)
{
    public string Code { get; } = code;

    public ErrorDto ToDto() => new(Code, Message);
}
