namespace LiveChat.Api.Services;

/// <summary>Checks every second for chats whose reply deadline has passed.</summary>
public class NoResponseMonitor(IServiceScopeFactory scopes, TimeProvider clock, ILogger<NoResponseMonitor> logger)
    : BackgroundService
{
    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1), clock);
        while (await timer.WaitForNextTickAsync(stoppingToken))
        {
            try
            {
                await using var scope = scopes.CreateAsyncScope();
                await scope.ServiceProvider.GetRequiredService<ChatService>().CloseOverdueAsync();
            }
            catch (Exception exception)
            {
                // The deadlines are in the database, so the next tick tries again.
                logger.LogError(exception, "Closing chats without a response failed");
            }
        }
    }
}
