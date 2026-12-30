using LiveChat.Api.Contracts;
using LiveChat.Api.Services;

namespace LiveChat.Api.Hubs;

public static class SendResults
{
    /// <summary>Returns a broken chat rule as a value, because SignalR hides exception details from clients.</summary>
    public static async Task<SendResult> From(Func<Task<MessageDto>> send)
    {
        try
        {
            return new SendResult(await send(), null);
        }
        catch (ChatException exception)
        {
            return new SendResult(null, exception.ToDto());
        }
    }
}
