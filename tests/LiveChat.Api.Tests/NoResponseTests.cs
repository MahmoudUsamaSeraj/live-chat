using LiveChat.Api.Contracts;
using LiveChat.Api.Files;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using LiveChat.Api.Tests.Support;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Tests;

public class NoResponseTests : IDisposable
{
    private const string Terminated =
        "The chat will be terminated because we have not received a response from you.";

    private readonly LiveChatFactory _app = new();

    public void Dispose() => _app.Dispose();

    [Fact]
    public async Task The_chat_ends_with_the_exact_message_one_minute_after_an_unanswered_admin_message()
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Admin);

        await PassAsync(59);
        Assert.Equal(ConversationStatus.Open, (await LoadAsync(sara)).Status);

        await PassAsync(1);
        var conversation = await LoadAsync(sara);
        Assert.Equal((ConversationStatus.Closed, CloseReason.NoResponse), (conversation.Status, conversation.CloseReason));
        var last = conversation.Messages.MaxBy(m => m.Id)!;
        Assert.Equal((MessageSender.System, Terminated), (last.Sender, last.Text));
    }

    [Fact]
    public async Task The_message_is_never_sent_twice()
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Admin);
        _app.Clock.Advance(TimeSpan.FromMinutes(2));

        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => _app.InChatAsync(chat => chat.CloseOverdueAsync())));

        Assert.Single((await LoadAsync(sara)).Messages, m => m.Sender == MessageSender.System);
    }

    [Fact]
    public async Task There_is_no_countdown_while_the_visitor_waits_for_the_admin()
    {
        var silent = await _app.StartChatAsync();
        var waiting = await _app.StartChatAsync();
        await SendAsync(waiting, MessageSender.Visitor);

        await PassAsync(3600);

        Assert.Equal(ConversationStatus.Open, (await LoadAsync(silent)).Status);
        Assert.Equal(ConversationStatus.Open, (await LoadAsync(waiting)).Status);
    }

    [Fact]
    public async Task A_text_reply_cancels_the_countdown()
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Admin);
        await PassAsync(59);
        await SendAsync(sara, MessageSender.Visitor);
        await PassAsync(3600);
        Assert.Equal(ConversationStatus.Open, (await LoadAsync(sara)).Status);
    }

    [Theory]
    [InlineData("photo.png", false)]
    [InlineData("voice.webm", true)]
    public async Task A_file_or_voice_reply_cancels_the_countdown(string name, bool isVoice)
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Admin);
        var file = new IncomingFile(name, isVoice ? TestFiles.Webm(2) : TestFiles.Png, isVoice);
        await _app.InChatAsync(chat =>
            chat.SendFileAsync(sara.ConversationId, MessageSender.Visitor, Guid.NewGuid(), file));
        await PassAsync(3600);
        Assert.Equal(ConversationStatus.Open, (await LoadAsync(sara)).Status);
    }

    [Fact]
    public async Task Another_admin_message_restarts_the_countdown()
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Admin);
        await PassAsync(40);
        await SendAsync(sara, MessageSender.Admin);
        await PassAsync(40);
        Assert.Equal(ConversationStatus.Open, (await LoadAsync(sara)).Status);
        await PassAsync(20);
        Assert.Equal(ConversationStatus.Closed, (await LoadAsync(sara)).Status);
    }

    [Fact]
    public async Task Recording_or_uploading_a_reply_restarts_the_countdown_but_never_starts_one()
    {
        var sara = await _app.StartChatAsync();
        await _app.InChatAsync(chat => chat.ExtendDeadlineAsync(sara.ConversationId));
        Assert.Null((await LoadAsync(sara)).ReplyDeadline);

        await SendAsync(sara, MessageSender.Admin);
        await PassAsync(50);
        await _app.InChatAsync(chat => chat.ExtendDeadlineAsync(sara.ConversationId));
        await PassAsync(50);
        Assert.Equal(ConversationStatus.Open, (await LoadAsync(sara)).Status);
        await PassAsync(10);
        Assert.Equal(ConversationStatus.Closed, (await LoadAsync(sara)).Status);
    }

    [Fact]
    public async Task A_reply_after_the_chat_ended_is_rejected()
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Admin);
        await PassAsync(60);
        var error = await Assert.ThrowsAsync<ChatException>(() => SendAsync(sara, MessageSender.Visitor));
        Assert.Equal("chatClosed", error.Code);
    }

    [Fact]
    public async Task A_reply_at_the_moment_of_expiry_either_keeps_the_chat_open_or_is_rejected()
    {
        for (var attempt = 0; attempt < 20; attempt++)
        {
            var sara = await _app.StartChatAsync();
            await SendAsync(sara, MessageSender.Admin);
            _app.Clock.Advance(TimeSpan.FromMinutes(1));

            var expiry = Task.Run(() => _app.InChatAsync(chat => chat.CloseOverdueAsync()));
            var reply = Task.Run(() => SendAsync(sara, MessageSender.Visitor));
            await expiry;
            var rejection = await Record.ExceptionAsync(() => reply);

            var conversation = await LoadAsync(sara);
            var terminations = conversation.Messages.Count(m => m.Sender == MessageSender.System);
            var replies = conversation.Messages.Count(m => m.Sender == MessageSender.Visitor);
            if (rejection is null)
            {
                Assert.Equal((ConversationStatus.Open, 0, 1), (conversation.Status, terminations, replies));
            }
            else
            {
                Assert.Equal("chatClosed", Assert.IsType<ChatException>(rejection).Code);
                Assert.Equal((ConversationStatus.Closed, 1, 0), (conversation.Status, terminations, replies));
            }
        }
    }

    [Fact]
    public async Task The_countdown_survives_a_restart_and_runs_by_itself()
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Admin);

        using var restarted = new LiveChatFactory(runMonitor: true, folder: _app.Folder);
        _ = restarted.Server;
        restarted.Clock.Advance(TimeSpan.FromSeconds(61));

        var status = ConversationStatus.Open;
        for (var i = 0; i < 100 && status == ConversationStatus.Open; i++)
        {
            await Task.Delay(50);
            restarted.Clock.Advance(TimeSpan.FromSeconds(1));
            status = await restarted.InDbAsync(db =>
                db.Conversations.Where(c => c.Id == sara.ConversationId).Select(c => c.Status).SingleAsync());
        }

        Assert.Equal(ConversationStatus.Closed, status);
    }

    private async Task PassAsync(int seconds)
    {
        _app.Clock.Advance(TimeSpan.FromSeconds(seconds));
        await _app.InChatAsync(chat => chat.CloseOverdueAsync());
    }

    private Task<MessageDto> SendAsync(TestVisitor visitor, MessageSender sender) =>
        _app.InChatAsync(chat => chat.SendTextAsync(visitor.ConversationId, sender, Guid.NewGuid(), "Hello"));

    private Task<Conversation> LoadAsync(TestVisitor visitor) => _app.InDbAsync(db =>
        db.Conversations.AsNoTracking().Include(c => c.Messages).SingleAsync(c => c.Id == visitor.ConversationId));
}
