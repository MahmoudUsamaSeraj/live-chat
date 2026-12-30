# Live chat

Visitors open a chat from a web page, and an admin answers all of them from one dashboard, in real time.

- **Backend:** ASP.NET Core (.NET 10), SignalR, EF Core 10, SQL Server
- **Frontend:** Angular 22 (standalone components, signals), TypeScript
- **Tests:** xUnit

## Run it

You need the .NET 10 SDK, Node.js (22.22.3, 24.15 or 26, or a later release of these), and SQL Server. SQL Server LocalDB, which comes with Visual Studio, is enough.

**1. Choose the admin password.** It is kept in .NET user secrets, outside the repository. The username is `admin`.

```powershell
dotnet user-secrets set "Admin:Password" "<your password>" --project src/LiveChat.Api
```

**2. Start the API.** It creates the database and its tables on the first run, and listens on http://localhost:5115.

```powershell
dotnet run --project src/LiveChat.Api
```

**3. Start the frontend** in a second terminal.

```powershell
cd frontend
npm install
npm start
```

- User page: http://localhost:4200
- Admin dashboard: http://localhost:4200/admin

Every browser tab on the user page is a separate visitor, so you can try several at once by opening more tabs.

`npm run build` puts the finished frontend in the API's web root. After that the API alone serves everything on port 5115.

### Another SQL Server

Development uses `(localdb)\MSSQLLocalDB` with Windows authentication. To use another server:

```powershell
dotnet user-secrets set "ConnectionStrings:Default" "<connection string>" --project src/LiveChat.Api
```

### LocalDB does not start

If the log mentions "misaligned log IOs", the disk reports a sector size above 4 KB, which SQL Server does not support.
Microsoft describes the fix in
[Troubleshoot errors related to system disk sector size greater than 4 KB](https://learn.microsoft.com/troubleshoot/sql/database-engine/database-file-operations/troubleshoot-os-4kb-disk-sector-size).

## Test it

```powershell
dotnet test
```

The tests run the real API in memory with a temporary SQLite database, so they need no setup. A fake clock moves time, so
no test waits for the one-minute timeout.

## Configuration

The admin changes the two user limits in the dashboard, under Settings. The rest is in `src/LiveChat.Api/appsettings.json`:

| Setting | Default | Meaning |
|---|---|---|
| `Chat:NoResponseTimeoutSeconds` | 60 | Time a user has to answer before the chat ends |
| `Chat:MaxFileSizeMb` | 10 | Largest upload, for both sides |
| `Chat:UploadsPath` | `App_Data/uploads` | Where files are stored |
| `Admin:Username` | `admin` | Admin account name |

## Where each requirement is implemented

Backend paths start at `src/LiveChat.Api`, frontend paths at `frontend/src/app`.

| Requirement | Backend | Frontend |
|---|---|---|
| Dashboard for admin | `Endpoints/AdminEndpoints.cs` | `admin/dashboard.ts` |
| Admin chats with multiple users at once | `Hubs/AdminHub.cs` | `admin/admin-chat.ts` |
| List of active users | `Services/ConversationQueries.cs`, `Services/PresenceTracker.cs` | `admin/conversation-list.ts` |
| Sent and seen flags | `Services/ChatService.cs` (`MarkSeenAsync`) | `chat/message-item.ts` |
| Maximum characters for users | `Services/ChatService.cs` (`SendTextAsync`) | `chat/composer.ts`, `admin/settings-dialog.ts` |
| Images and documents, both sides | `Files/FileValidator.cs`, `Endpoints/FileEndpoints.cs` | `chat/image-attachment.ts`, `chat/document-attachment.ts` |
| Voice recordings, both sides | `Files/AudioDuration.cs` | `chat/voice-recorder.ts`, `chat/voice-player.ts` |
| Maximum minutes for users | `Files/FileValidator.cs` (`CheckDuration`) | `chat/voice-recorder.ts` |
| Message after 1 minute without a response | `Services/NoResponseMonitor.cs`, `Services/ChatService.cs` (`CloseOverdueAsync`) | `chat/message-item.ts` |
| User can open a chat | `Endpoints/VisitorEndpoints.cs` | `visitor/visitor-page.ts` |

## How it works

- Text messages and all live updates go over SignalR. Files are uploaded over HTTP. Both end in `ChatService`, which holds
  every rule of a conversation.
- Visitors and the admin have separate hubs and separate sign-ins. A visitor gets a random token that opens one
  conversation only, and the database stores just its hash. The admin signs in with a password and gets a cookie.
- Changes to one conversation run one at a time (`ConversationLocks`). When a reply and the timeout arrive together, one of
  them wins: the chat stays open with the reply, or it is closed and the reply is rejected.
- The reply deadline is stored in the database, so it survives a restart.
- The browser gives every message an id. Sending it again after a lost connection returns the first copy.
- Uploads are checked by content as well as by extension, stored under generated names outside the web root, and served only
  to the admin and the visitor who owns the conversation.

## Assumptions

- "Maximum number of minutes" is the length of **one voice recording**, not of the whole chat.
- After the termination message the chat is closed, and the user can start a new one.
- The countdown starts when the admin sends a message. It does not run while the user is waiting for the admin.
- Recording or uploading a reply restarts the countdown, because a permitted two-minute recording would otherwise be cut off
  by the one-minute timeout. Typing does not.
- "Active users" are the ones with an open chat. A user who leaves is shown as offline until the chat is closed.
- "Seen" means that the chat was open in a visible browser tab.
- A recording may exceed the limit by two seconds, because encoders round differently.

## Limits of this version

- Run a single instance of the API. Presence and locks are kept in memory, so several instances would need a shared store and
  a SignalR backplane.
- Browsers allow the microphone only on `localhost` or over HTTPS.
