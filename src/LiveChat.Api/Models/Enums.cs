namespace LiveChat.Api.Models;

public enum ConversationStatus { Open, Closed }

public enum CloseReason { ClosedByAdmin, NoResponse }

public enum MessageSender { Visitor, Admin, System }

public enum MessageKind { Text, Image, Document, Voice }
