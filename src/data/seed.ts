export type Person = {
  id: string; name: string; role: string; group: string; email: string;
  birthday: string; note: string; initials: string; color: string; demo: boolean;
};
export type Experience = {
  id: string; type: string; title: string; recipient: string; message: string;
  date: string; status: string; theme: string; favorite: boolean; demo: boolean;
  photo?: string; signature?: string;
};
export type Memory = {
  id: string; title: string; date: string; category: string; caption: string;
  theme: string; people: string[]; photo?: string; demo: boolean;
  albumId?: string; mediaIds?: string[]; tags?: string[]; location?: string;
};
export type AlbumFolder = { id: string; name: string; createdAt: string; parentId?: string };
export type Album = { id: string; name: string; description: string; createdAt: string; folderId?: string; coverAssetId?: string; memoryIds: string[] };
export type MediaAsset = {
  id: string; name: string; mimeType: string; size: number; createdAt: string;
  kind: 'image' | 'video' | 'file'; caption: string; tags: string[]; people: string[];
  albumId?: string; folderId?: string; memoryId?: string;
};
export type CelebrationGuest = { id: string; name: string; email?: string; status: 'pending' | 'attending' | 'declined' | 'maybe'; note?: string; respondedAt?: string };
export type GuestbookEntry = { id: string; author: string; message: string; createdAt: string };
export type Celebration = {
  id: string; title: string; type: string; date: string; endDate?: string; time?: string;
  location?: string; description: string; host: string; theme: string; visibility: 'private' | 'invitation';
  guests: CelebrationGuest[]; guestbook: GuestbookEntry[]; createdAt: string; updatedAt: string;
  coverAssetId?: string; status: 'planning' | 'ready' | 'completed';
};
export type JournalEntry = { id: string; title: string; content: string; date: string; mood: string; tags: string[]; attachmentIds: string[]; createdAt: string; updatedAt: string };
export type CreativeDesign = { id: string; title: string; recipient: string; message: string; theme: string; font: string; align: 'left' | 'center' | 'right'; layout: 'portrait' | 'square' | 'landscape'; decoration: string; accent: string; photoAssetId?: string; createdAt: string; updatedAt: string; status: 'draft' | 'approved' };
export type BusinessRecipient = { id: string; name: string; email: string; group: string; customMessage?: string; approved: boolean };
export type Occasion = {
  id: string; title: string; date: string; person: string; type: string; daysAway: number; demo: boolean;
  recurrence?: 'none' | 'yearly' | 'monthly' | 'weekly'; description?: string; reminderEnabled?: boolean;
};
export type Circle = {
  id: string; name: string; description: string; members: number; contributions: number;
  status: string; theme: string; demo: boolean;
};
export type CircleMember = { id: string; name: string; role: 'owner' | 'contributor' | 'viewer'; joinedAt: string };
export type CircleContribution = { id: string; memberId: string; author: string; title: string; message: string; createdAt: string };
export type SharedSpace = {
  id: string; circleId: string; name: string; description: string; theme: string;
  ownerName: string; role: 'owner' | 'contributor' | 'viewer'; localMemberId: string;
  members: CircleMember[]; contributions: CircleContribution[]; createdAt: string; updatedAt: string;
};
export type NotificationSettings = { enabled: boolean; time: string; lastDelivered: Record<string, string> };

export type Letter = {
  id: string; title: string; recipient: string; scheduled: string; status: string;
  excerpt: string; demo: boolean; content?: string; attachmentIds?: string[]; reminderSentAt?: string;
};
export type InboxItem = {
  id: string; sender: string; title: string; message: string; date: string;
  kind: string; unread: boolean; demo: boolean;
};
export type Campaign = {
  id: string; name: string; audience: string; recipients: number; status: string;
  date: string; theme: string; demo: boolean; recipientsList?: BusinessRecipient[];
  messageTemplate?: string; brandName?: string; approvalNotes?: string;
};
export type Template = {
  id: string; name: string; category: string; description: string; theme: string;
  style: string; demo: boolean;
};
export type Workspace = {
  people: Person[]; experiences: Experience[]; memories: Memory[];
  occasions: Occasion[]; circles: Circle[]; letters: Letter[];
  inbox: InboxItem[]; campaigns: Campaign[]; templates: Template[];
  sharedSpaces: SharedSpace[]; notificationSettings: NotificationSettings;
  demoMode: boolean; workspaceName: string; createdAt: string;
  albums: Album[]; folders: AlbumFolder[]; mediaAssets: MediaAsset[];
  celebrations: Celebration[]; journalEntries: JournalEntry[]; designs: CreativeDesign[];
};

export function createEmptyWorkspace(): Workspace {
  return {
    people: [], experiences: [], memories: [], occasions: [], circles: [], letters: [], inbox: [], campaigns: [],
    templates: [], sharedSpaces: [], albums: [], folders: [], mediaAssets: [], celebrations: [], journalEntries: [], designs: [],
    notificationSettings: { enabled: false, time: '09:00', lastDelivered: {} },
    demoMode: false, workspaceName: 'My Year of Us', createdAt: new Date().toISOString()
  };
}
