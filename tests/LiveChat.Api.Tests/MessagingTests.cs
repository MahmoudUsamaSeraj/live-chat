using System.Collections.Concurrent;
using System.Net.Http.Json;
using LiveChat.Api.Contracts;
using LiveChat.Api.Models;
using LiveChat.Api.Services;
using LiveChat.Api.Tests.Support;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Tests;

public class MessagingTests : IDisposable
{
    private readonly LiveChatFactory _app = new();

    public void Dispose() => _app.Dispose();

    [Fact]
    public async Task Admin_chats_with_two_visitors_at_once_and_each_sees_only_their_own_messages()
    {
        var sara = await _app.StartChatAsync("Sara");
        var omar = await _app.StartChatAsync("Omar");
        await using var admin = await _app.AdminConnectionAsync();
        await using var saraHub = _app.VisitorConnection(sara);
        await using var omarHub = _app.VisitorConnection(omar);
        var (atAdmin, atSara, atOmar) = (Received(admin), Received(saraHub), Received(omarHub));
        await Task.WhenAll(admin.StartAsync(), saraHub.StartAsync(), omarHub.StartAsync());

        await saraHub.InvokeAsync<SendResult>("SendText", Guid.NewGuid(), "I am Sara");
        await omarHub.InvokeAsync<SendResult>("SendText", Guid.NewGuid(), "I am Omar");
        await admin.InvokeAsync<SendResult>("SendText", sara.ConversationId, Guid.NewGuid(), "Hello Sara");
        await admin.InvokeAsync<SendResult>("SendText", omar.ConversationId, Guid.NewGuid(), "Hello Omar");

        await WaitUntilAsync(() => atAdmin.Count == 4 && atSara.Count == 2 && atOmar.Count == 2);
        Assert.Equal(["I am Sara", "Hello Sara"], atSara.Select(m => m.Text));
        Assert.Equal(["I am Omar", "Hello Omar"], atOmar.Select(m => m.Text));
    }

    [Fact]
    public async Task The_list_shows_presence_last_message_and_unread_count()
    {
        var sara = await _app.StartChatAsync("Sara");
        var admin = await _app.SignInAdminAsync();
        Assert.False((await SummaryAsync(admin)).IsOnline);

        await using (var hub = _app.VisitorConnection(sara))
        {
            await hub.StartAsync();
            Assert.True((await SummaryAsync(admin)).IsOnline);
            await hub.InvokeAsync<SendResult>("SendText", Guid.NewGuid(), "One");
            await hub.InvokeAsync<SendResult>("SendText", Guid.NewGuid(), "Two");
        }

        var summary = await SummaryAsync(admin);
        for (var i = 0; summary.IsOnline && i < 100; i++)
        {
            await Task.Delay(50);
            summary = await SummaryAsync(admin);
        }

        Assert.False(summary.IsOnline);
        Assert.Equal(ConversationStatus.Open, summary.Status);
        Assert.Equal("Two", summary.LastMessage!.Text);
        Assert.Equal(2, summary.UnreadCount);
    }

    [Fact]
    public void A_visitor_stays_online_until_the_last_tab_closes()
    {
        var presence = new PresenceTracker();
        Assert.True(presence.Connect(1, "a"));
        Assert.False(presence.Connect(1, "b"));
        Assert.False(presence.Disconnect(1, "a"));
        Assert.True(presence.IsOnline(1));
        Assert.True(presence.Disconnect(1, "b"));
        Assert.False(presence.IsOnline(1));
    }

    [Fact]
    public async Task Seen_marks_the_other_sides_messages_up_to_the_last_one_on_screen()
    {
        var sara = await _app.StartChatAsync();
        var first = await SendAsync(sara, MessageSender.Admin, "First");
        var own = await SendAsync(sara, MessageSender.Visitor, "Own");
        var second = await SendAsync(sara, MessageSender.Admin, "Second");
        Assert.All([first, own, second], m => Assert.Null(m.SeenAt));

        await _app.InChatAsync(chat => chat.MarkSeenAsync(sara.ConversationId, MessageSender.Visitor, first.Id));
        Assert.Equal([first.Id], await SeenIdsAsync());

        await _app.InChatAsync(chat => chat.MarkSeenAsync(sara.ConversationId, MessageSender.Visitor, second.Id));
        Assert.Equal([first.Id, second.Id], await SeenIdsAsync());

        await _app.InChatAsync(chat => chat.MarkSeenAsync(sara.ConversationId, MessageSender.Admin, second.Id));
        Assert.Equal([first.Id, own.Id, second.Id], await SeenIdsAsync());

        Task<List<int>> SeenIdsAsync() => _app.InDbAsync(db =>
            db.Messages.Where(m => m.SeenAt != null).OrderBy(m => m.Id).Select(m => m.Id).ToListAsync());
    }

    [Fact]
    public async Task The_sender_is_told_when_a_message_is_seen()
    {
        var sara = await _app.StartChatAsync();
        await using var admin = await _app.AdminConnectionAsync();
        await using var saraHub = _app.VisitorConnection(sara);
        var seen = new TaskCompletionSource<MessagesSeenDto>();
        admin.On<MessagesSeenDto>("MessagesSeen", seen.SetResult);
        await Task.WhenAll(admin.StartAsync(), saraHub.StartAsync());

        var sent = await admin.InvokeAsync<SendResult>("SendText", sara.ConversationId, Guid.NewGuid(), "Hello");
        await saraHub.InvokeAsync("MarkSeen", sent.Message!.Id);

        Assert.Equal([sent.Message.Id], (await seen.Task.WaitAsync(TimeSpan.FromSeconds(10))).MessageIds);
    }

    [Fact]
    public async Task Retrying_a_message_does_not_send_it_twice()
    {
        var sara = await _app.StartChatAsync();
        var id = Guid.NewGuid();
        var results = await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => _app.InChatAsync(chat =>
            chat.SendTextAsync(sara.ConversationId, MessageSender.Visitor, id, "Hello"))));

        Assert.Single(results.Select(m => m.Id).Distinct());
        Assert.Equal(1, await _app.InDbAsync(db => db.Messages.CountAsync()));
    }

    [Fact]
    public async Task The_character_limit_applies_to_visitors_only()
    {
        var sara = await _app.StartChatAsync();
        await SendAsync(sara, MessageSender.Visitor, new string('a', 500));
        await SendAsync(sara, MessageSender.Admin, new string('a', 501));

        var error = await Assert.ThrowsAsync<ChatException>(() =>
            SendAsync(sara, MessageSender.Visitor, new string('a', 501)));
        Assert.Equal("messageTooLong", error.Code);
    }

    [Fact]
    public async Task New_limits_reach_connected_visitors_and_are_enforced()
    {
        var sara = await _app.StartChatAsync();
        await using var hub = _app.VisitorConnection(sara);
        var limits = new TaskCompletionSource<VisitorLimitsDto>();
        hub.On<VisitorLimitsDto>("LimitsChanged", limits.SetResult);
        await hub.StartAsync();

        var admin = await _app.SignInAdminAsync();
        (await admin.PutAsJsonAsync("/api/admin/settings", new SettingsDto(5, 1))).EnsureSuccessStatusCode();

        Assert.Equal(new VisitorLimitsDto(5, 1, 10), await limits.Task.WaitAsync(TimeSpan.FromSeconds(10)));
        var tooLong = await hub.InvokeAsync<SendResult>("SendText", Guid.NewGuid(), "123456");
        Assert.Equal("messageTooLong", tooLong.Error!.Code);
    }

    [Theory]
    [InlineData(0, 2)]
    [InlineData(5001, 2)]
    [InlineData(500, 0)]
    [InlineData(500, 16)]
    public async Task Senseless_limits_are_rejected(int characters, double minutes)
    {
        var admin = await _app.SignInAdminAsync();
        var response = await admin.PutAsJsonAsync("/api/admin/settings", new SettingsDto(characters, minutes));
        Assert.Equal(System.Net.HttpStatusCode.BadRequest, response.StatusCode);
        Assert.Equal("invalidSettings", (await response.Content.ReadFromJsonAsync<ErrorDto>())!.Code);
    }

    [Fact]
    public async Task Nobody_can_write_in_a_chat_that_the_admin_closed()
    {
        var sara = await _app.StartChatAsync();
        var admin = await _app.SignInAdminAsync();
        var path = $"/api/admin/conversations/{sara.ConversationId}/close";
        (await admin.PostAsync(path, null)).EnsureSuccessStatusCode();
        Assert.Equal(System.Net.HttpStatusCode.Conflict, (await admin.PostAsync(path, null)).StatusCode);

        foreach (var sender in new[] { MessageSender.Visitor, MessageSender.Admin })
        {
            var error = await Assert.ThrowsAsync<ChatException>(() => SendAsync(sara, sender, "Hello?"));
            Assert.Equal("chatClosed", error.Code);
        }
    }

    private Task<MessageDto> SendAsync(TestVisitor visitor, MessageSender sender, string text) =>
        _app.InChatAsync(chat => chat.SendTextAsync(visitor.ConversationId, sender, Guid.NewGuid(), text));

    private static async Task<ConversationSummaryDto> SummaryAsync(HttpClient admin) => Assert.Single(
        (await admin.GetFromJsonAsync<List<ConversationSummaryDto>>("/api/admin/conversations", LiveChatFactory.Json))!);

    private static ConcurrentQueue<MessageDto> Received(HubConnection connection)
    {
        var messages = new ConcurrentQueue<MessageDto>();
        connection.On<MessageDto>("MessageReceived", messages.Enqueue);
        return messages;
    }

    private static async Task WaitUntilAsync(Func<bool> condition)
    {
        for (var i = 0; i < 200 && !condition(); i++)
        {
            await Task.Delay(50);
        }

        Assert.True(condition(), "The expected events did not arrive in time.");
    }
}
