namespace LiveChat.Api.Services;

/// <summary>
/// Makes changes to one conversation happen one at a time, so that a reply and the no-response
/// timeout can never both succeed. A fixed set of locks is shared by all conversations.
/// </summary>
public class ConversationLocks
{
    private readonly SemaphoreSlim[] _locks = Enumerable.Range(0, 64).Select(_ => new SemaphoreSlim(1, 1)).ToArray();

    public async Task<IDisposable> AcquireAsync(int conversationId)
    {
        var semaphore = _locks[conversationId % _locks.Length];
        await semaphore.WaitAsync();
        return new Releaser(semaphore);
    }

    private sealed class Releaser(SemaphoreSlim semaphore) : IDisposable
    {
        public void Dispose() => semaphore.Release();
    }
}
