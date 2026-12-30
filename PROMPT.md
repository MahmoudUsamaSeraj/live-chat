# Build a Live Chat application

Build a complete, working live chat application from scratch in the current folder. Visitors open a chat from a user page, and an admin answers many of them at once from a dashboard. This is a hiring task: a reviewer will clone it, run it, click through every requirement, and read the code. Correct behaviour and readable code matter more than extra features.

## Original requirements

- Dashboard for admin
- Admin can chat with multiple users at the same time
- List of active users
- Show send and seen flag
- Set the maximum number of characters on the user side
- Admin and user can send images and documents
- Admin and user can send voice recordings
- Set the maximum number of minutes on the user side
- Send this message 1 minute after no response from the user: "The chat will be terminated because we have not received a response from you."
- User page: user can open chat

## Stack

- Backend: ASP.NET Core on .NET 10, SignalR for real time, EF Core 10 with Microsoft SQL Server (`Microsoft.EntityFrameworkCore.SqlServer`)
- Frontend: React + TypeScript + Vite, `@microsoft/signalr`
- Tests: xUnit for the backend

Use SQL Server, not PostgreSQL. SQL Server LocalDB is installed on this Windows machine, so use it for development with Windows authentication and no password: `Server=(localdb)\MSSQLLocalDB;Database=LiveChat;Trusted_Connection=True;TrustServerCertificate=True`. That connection string holds no secret, so it can be committed in `appsettings.Development.json`; an environment variable or user secrets must be able to override it for a full SQL Server instance. Docker is not installed, so do not depend on it. Keep the admin password out of git.

Keep the structure simple: one API project, one test project, one frontend app with the routes `/` (user) and `/admin` (dashboard). No microservices, CQRS, or generic repository layers.

## Behaviour

### User page (`/`)
- An "Open chat" button opens the chat window. The user enters a display name and the chat starts; no account is needed.
- The server issues the visitor a random, unguessable session token. Refreshing the page or reconnecting resumes the same open conversation with its history.
- After a chat is closed, the input is disabled and the user can start a new chat.

### Admin dashboard (`/admin`)
- Admin signs in. Seed one admin account from configuration, with the password hashed in the database. All admin endpoints and hub methods require this sign-in.
- The sidebar lists active users, updated live: name, online/offline state, last message preview, and unread count. An active user is one with an open conversation; a user who disconnects stays listed as offline until the conversation closes.
- Admin can switch between conversations without losing drafts or missing messages in the others, and can close a conversation manually.
- A settings screen edits the limits below.

### Sent and seen flags
- Each of the sender's own messages shows "Sent" once the server has saved it, and "Seen" once the other side has actually viewed it: that conversation is open and the browser tab is visible. Receiving a message in the background does not count as seen.
- Failed sends show an error with a retry. A retry must not create a duplicate message.

### Limits on the user side
- Admin sets the maximum characters per message (default 500) and the maximum voice recording length in minutes (default 2). I am reading "maximum number of minutes" as the length of one voice recording; record this assumption in the README.
- The limits apply to users, not to the admin. Changes reach users who are already connected, without a refresh.
- The user sees a character counter, and recording stops automatically at the limit.
- The server enforces both limits too. Do not trust a duration sent by the client: determine it from the uploaded audio itself. Browser-recorded WebM often has no duration in its header, so handle that case, and allow a small tolerance (about 2 seconds) for encoding differences.

### Images, documents and voice
- Both sides can send images (jpg, png, gif, webp), documents (pdf, doc, docx, xls, xlsx, txt), and voice recordings made in the browser with `MediaRecorder`.
- Images show inline, documents show as a download with name and size, and voice messages have a player. Let the sender preview or discard a recording before sending it.
- Pick a recording format the browser supports: Chrome and Firefox differ from Safari. Show a clear message when microphone permission is denied.
- Maximum file size is 10 MB, configurable. Validate the extension and the file's actual content on the server, store files outside the web root under generated names, and serve them only to the admin and the visitor who owns that conversation.

### Inactivity
- The 1-minute countdown starts when the admin sends a message and the user has not replied. Another admin message restarts it. Any message from the user (text, file, or voice) cancels it. It does not run while the user is the one waiting for the admin.
- When it expires, the server posts this exact text as a system message visible to both sides, then closes the conversation:
  `The chat will be terminated because we have not received a response from you.`
- Run it on the server, not in the browser. Store the deadline in the database so it survives a server restart, and make the duration configurable.
- A reply arriving at the same moment as the expiry must leave a consistent result: either the reply is accepted and the chat stays open, or the chat is closed and the reply is rejected with a clear message. The termination message is never sent twice.

## Interface

Clean and responsive, in English. The user page must work well on a phone. Include sensible empty, loading, error, and reconnecting states. Render message text as plain text, never as HTML.

## How to work

1. Write a short plan first, then build in this order: data model and API, real-time text chat, sent/seen flags, settings and limits, attachments, voice, inactivity, interface polish.
2. After each stage, run the build and tests and fix failures before moving on. Commit each stage to git with a clear message. Never commit secrets, uploaded files, `bin`, `obj`, or `node_modules`.
3. Write automated tests for the character limit, voice length limit, file validation, attachment access, seen status, and the inactivity rules, including the reply/expiry race. Use a controllable clock (`TimeProvider`) so that no test waits a real minute.
4. If something is unclear, choose the simplest reasonable option and note it in the README. Do not leave TODOs, placeholder features, or mock data.

## Done means

- The backend and frontend build without errors and all tests pass.
- You ran the app and checked the full flow with one admin and at least two users chatting at the same time. Tell me plainly about anything you could not check yourself, such as real microphone recording.
- `README.md` covers prerequisites, database setup, setting the connection string and admin password, run and test commands, a short architecture overview, assumptions, and a table mapping each original requirement to where it is implemented.

Finish with a summary of what works, what you verified and how, and any known limitations.
