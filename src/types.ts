export interface UserProfile {
  uid: string;
  username: string;
  createdAt: any; // Firestore Timestamp
  role?: string; // 'admin' | 'user'
}

export interface Chat {
  chatId: string;
  type: "global" | "private" | "group";
  participants: string[]; // List of uids
  name?: string; // Group Name
  createdBy?: string; // Group Creator uid
  // Extra fields for rich display in lists
  lastMessageText?: string;
  lastMessageTime?: any;
  unreadCount?: number;
}

export interface Message {
  id?: string; // Document ID
  senderId: string;
  senderName: string;
  text: string;
  timestamp: any; // Firestore Timestamp
  isEdited?: boolean;
}
