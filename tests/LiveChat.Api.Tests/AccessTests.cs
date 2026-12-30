using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using LiveChat.Api.Contracts;
using LiveChat.Api.Models;
using LiveChat.Api.Tests.Support;
using Microsoft.AspNetCore.SignalR.Client;
using Microsoft.EntityFrameworkCore;

namespace LiveChat.Api.Tests;

public class AccessTests : IDisposable
{
    private readonly LiveChatFactory _app = new();

    public void Dispose() => _app.Dispose();

    [Theory]
    [InlineData("me")]
    [InlineData("conversations")]
    [InlineData("conversations/1/messages")]
    [InlineData("settings")]
    [InlineData("files/1")]
    public async Task Admin_endpoints_reject_anonymous_users_and_visitors(string path)
    {
        var visitor = await _app.StartChatAsync();
        Assert.Equal(HttpStatusCode.Unauthorized, (await _app.CreateClient().GetAsync($"/api/admin/{path}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await visitor.Client.GetAsync($"/api/admin/{path}")).StatusCode);
    }

    [Fact]
    public async Task Admin_signs_in_with_the_right_password_only()
    {
        var client = _app.CreateClient();
        var wrong = await client.PostAsJsonAsync("/api/admin/login", new LoginRequest("admin", "wrong"));
        Assert.Equal(HttpStatusCode.Unauthorized, wrong.StatusCode);

        var signedIn = await _app.SignInAdminAsync();
        var admin = await signedIn.GetFromJsonAsync<AdminDto>("/api/admin/me");
        Assert.Equal("admin", admin!.Username);

        await signedIn.PostAsync("/api/admin/logout", null);
        Assert.Equal(HttpStatusCode.Unauthorized, (await signedIn.GetAsync("/api/admin/me")).StatusCode);
    }

    [Fact]
    public async Task Passwords_and_session_tokens_are_stored_as_hashes()
    {
        var visitor = await _app.StartChatAsync();
        var admin = await _app.InDbAsync(db => db.Admins.SingleAsync());
        var conversation = await _app.InDbAsync(db => db.Conversations.SingleAsync());
        Assert.DoesNotContain(LiveChatFactory.AdminPassword, admin.PasswordHash);
        Assert.NotEqual(visitor.Token, conversation.TokenHash);
    }

    [Fact]
    public async Task Hubs_reject_anonymous_connections_and_visitors_cannot_use_the_admin_hub()
    {
        var visitor = await _app.StartChatAsync();
        await using var unknown = _app.VisitorConnection(visitor with { Token = "guess" });
        await Assert.ThrowsAsync<HttpRequestException>(() => unknown.StartAsync());

        var response = await visitor.Client.PostAsync("/hubs/admin/negotiate?negotiateVersion=1", null);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Fact]
    public async Task A_visitor_resumes_only_their_own_chat()
    {
        var sara = await _app.StartChatAsync("Sara");
        var omar = await _app.StartChatAsync("Omar");
        await _app.InChatAsync(chat => chat.SendTextAsync(sara.ConversationId, MessageSender.Visitor, Guid.NewGuid(), "Hi"));

        var sarasChat = await sara.Client.GetFromJsonAsync<VisitorChatDto>("/api/visitor/chat", LiveChatFactory.Json);
        var omarsChat = await omar.Client.GetFromJsonAsync<VisitorChatDto>("/api/visitor/chat", LiveChatFactory.Json);
        Assert.Equal("Hi", Assert.Single(sarasChat!.Messages).Text);
        Assert.Equal("Omar", omarsChat!.VisitorName);
        Assert.Empty(omarsChat.Messages);
    }

    [Fact]
    public async Task Files_are_served_to_the_owner_and_the_admin_only()
    {
        var sara = await _app.StartChatAsync("Sara");
        var omar = await _app.StartChatAsync("Omar");
        var admin = await _app.SignInAdminAsync();

        var sent = await UploadAsync(sara.Client, "/api/visitor/files", "photo.png", TestFiles.Png);
        var path = $"files/{sent.File!.Id}";

        Assert.Equal(TestFiles.Png, await sara.Client.GetByteArrayAsync($"/api/visitor/{path}"));
        Assert.Equal(TestFiles.Png, await admin.GetByteArrayAsync($"/api/admin/{path}"));
        Assert.Equal(HttpStatusCode.NotFound, (await omar.Client.GetAsync($"/api/visitor/{path}")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await _app.CreateClient().GetAsync($"/api/visitor/{path}")).StatusCode);
    }

    [Fact]
    public async Task Both_sides_can_send_files_and_rejected_files_leave_nothing_behind()
    {
        var sara = await _app.StartChatAsync();
        var admin = await _app.SignInAdminAsync();

        var document = await UploadAsync(
            admin, $"/api/admin/conversations/{sara.ConversationId}/files", "offer.pdf", TestFiles.Pdf);
        Assert.Equal((MessageSender.Admin, MessageKind.Document), (document.Sender, document.Kind));

        var voice = await UploadAsync(sara.Client, "/api/visitor/files", "voice.webm", TestFiles.Webm(3), isVoice: true);
        Assert.Equal((MessageKind.Voice, 3.0), (voice.Kind, voice.File!.DurationSeconds));

        var rejected = await sara.Client.PostAsync("/api/visitor/files", Form("photo.png", TestFiles.Executable, false));
        Assert.Equal(HttpStatusCode.BadRequest, rejected.StatusCode);
        Assert.Equal("fileContentMismatch", (await rejected.Content.ReadFromJsonAsync<ErrorDto>())!.Code);
        Assert.Equal(2, Directory.GetFiles(Path.Combine(_app.Folder, "uploads")).Length);
    }

    [Fact]
    public async Task Retrying_an_upload_does_not_send_or_store_it_twice()
    {
        var sara = await _app.StartChatAsync();
        var id = Guid.NewGuid();
        var first = await UploadAsync(sara.Client, "/api/visitor/files", "photo.png", TestFiles.Png, clientMessageId: id);
        var second = await UploadAsync(sara.Client, "/api/visitor/files", "photo.png", TestFiles.Png, clientMessageId: id);

        Assert.Equal(first.Id, second.Id);
        Assert.Equal(first.File, second.File);
        Assert.Single(Directory.GetFiles(Path.Combine(_app.Folder, "uploads")));
        Assert.Equal(TestFiles.Png, await sara.Client.GetByteArrayAsync($"/api/visitor/files/{second.File!.Id}"));
    }

    private static async Task<MessageDto> UploadAsync(HttpClient client, string path, string name, byte[] content,
        bool isVoice = false, Guid? clientMessageId = null)
    {
        var response = await client.PostAsync(path, Form(name, content, isVoice, clientMessageId));
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return (await response.Content.ReadFromJsonAsync<MessageDto>(LiveChatFactory.Json))!;
    }

    private static MultipartFormDataContent Form(string name, byte[] content, bool isVoice, Guid? id = null)
    {
        var file = new ByteArrayContent(content);
        file.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        return new MultipartFormDataContent
        {
            { file, "file", name },
            { new StringContent((id ?? Guid.NewGuid()).ToString()), "clientMessageId" },
            { new StringContent(isVoice.ToString()), "isVoice" },
        };
    }
}
