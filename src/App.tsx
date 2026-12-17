import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight, Bell, BookHeart, BriefcaseBusiness, CalendarDays, CalendarHeart,
  Check, CheckCircle2, ChevronRight, Cloud, CloudOff, Database, Download,
  FileHeart, Gift, HardDrive, Heart, ImagePlus, Inbox, Info, LayoutDashboard,
  LockKeyhole, Mail, Menu, Plus, Search, Send, Settings, ShieldCheck, Sparkles,
  Sprout, Star, Upload, Users, UsersRound, X, Palette, Share2, Smartphone,
  CircleUserRound, Copy, UserPlus, MessageSquare, Eye, Crown, Link2,
  BellRing, Clock3, FileUp, FileDown, type LucideIcon
} from 'lucide-react';
import {
  createEmptyWorkspace,
  type Workspace, type Person, type Experience, type Memory, type Occasion,
  type SharedSpace, type CircleContribution
} from './data/seed';
import { loadWorkspace, saveWorkspace, requestPersistentStorage, migrateWorkspace } from './lib/localStore';
import {
  buildFragmentLink, readFragmentPayload, isValidPublicExperience, isValidCircleInvite,
  makeContributionPack, makeSpaceSnapshotPack, type PublicExperiencePayload, type CircleInvitePayload
} from './lib/sharing';
import { requestLocalNotificationPermission, showLocalNotification } from './lib/localNotifications';
import { getRemotePushConfiguration, getExistingRemotePushSubscription, isRemotePushSupported, subscribeForRemotePush, unsubscribeFromRemotePush, exportRemotePushSubscription } from './lib/remotePush';
import { signPayload, verifySignedPayload } from './lib/cryptoIdentity';
import { decryptPackage, encryptPackage, isEncryptedPackage } from './lib/backupCrypto';
import DirectTransfer from './components/DirectTransfer';
import { occursOnDate } from './lib/calendar';
import { deleteMediaBlob, getMediaBlob, readFileAsDataUrl, restoreMediaBlob, saveMediaBlob } from './lib/mediaStore';
import MemoryLibrary from './components/MemoryLibrary';
import CelebrationEngine from './components/CelebrationEngine';
import CreativeStudio from './components/CreativeStudio';
import LettersJournal from './components/LettersJournal';
import YearReview from './components/YearReview';
import MomentsCalendar from './components/MomentsCalendar';
import BusinessAppreciation from './components/BusinessAppreciation';

type Page = 'home' | 'create' | 'appreciation' | 'greetings' | 'design' | 'people' | 'calendar' | 'memories' | 'circles' | 'letters' | 'inbox' | 'business' | 'space' | 'admin' | 'celebrations' | 'yearbook';
type Modal = 'experience' | 'person' | 'memory' | 'occasion' | 'circle' | 'letter' | 'campaign' | 'preview' | null;
type FormState = {
  type: string; title: string; recipient: string; message: string; theme: string; date: string;
  group: string; role: string; name: string; note: string; category: string; person: string; birthday: string;
  circleName: string; description: string; campaignName: string; audience: string;
};

const navGroups: { label: string; items: { id: Page; label: string; icon: LucideIcon }[] }[] = [
  { label: 'YOUR SPACE', items: [{ id: 'home', label: 'Overview', icon: LayoutDashboard }, { id: 'create', label: 'Create something', icon: Plus }] },
  { label: 'CREATE & CELEBRATE', items: [{ id: 'appreciation', label: 'Appreciation', icon: Heart }, { id: 'greetings', label: 'Greetings', icon: Gift }, { id: 'celebrations', label: 'Celebration engine', icon: CalendarHeart }, { id: 'design', label: 'Creative studio', icon: Palette }] },
  { label: 'PEOPLE & MEMORIES', items: [{ id: 'people', label: 'My people', icon: Users }, { id: 'calendar', label: 'Moments calendar', icon: CalendarDays }, { id: 'memories', label: 'Memory library', icon: BookHeart }, { id: 'yearbook', label: 'Year in review', icon: FileHeart }, { id: 'circles', label: 'Our Circle', icon: UsersRound }, { id: 'letters', label: 'Letters & journal', icon: Mail }] },
  { label: 'STAY CONNECTED', items: [{ id: 'inbox', label: 'Inbox', icon: Inbox }] },
  { label: 'WORK & SETTINGS', items: [{ id: 'business', label: 'Business suite', icon: BriefcaseBusiness }, { id: 'space', label: 'My space & settings', icon: Settings }, { id: 'admin', label: 'Workspace overview', icon: ShieldCheck }] }
];
const pageTitles: Record<Page, string> = {
  home: 'Your space', create: 'Create something meaningful', appreciation: 'Appreciation studio',
  greetings: 'Greeting studio', design: 'Design studio', people: 'The people who matter',
  calendar: 'Moments worth remembering', memories: 'Your memory collection', circles: 'Better, together',
  letters: 'Letters to tomorrow', inbox: 'A little something for you', business: 'Business appreciation',
  space: 'Your space, your way', admin: 'Workspace overview', celebrations: 'Plan a celebration', yearbook: 'Your year in review'
};
const themesList = [
  { id: 'evergreen', label: 'Evergreen' }, { id: 'champagne', label: 'Champagne' },
  { id: 'cranberry', label: 'Cranberry' }, { id: 'midnight', label: 'Midnight' },
  { id: 'linen', label: 'Linen' }, { id: 'terracotta', label: 'Terracotta' }
];
const initialForm = (): FormState => ({
  type: 'appreciation', title: '', recipient: '', message: '', theme: 'evergreen',
  date: (() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; })(), group: 'Friends', role: 'Friend',
  name: '', note: '', category: 'Everyday', person: '', birthday: '', circleName: '',
  description: '', campaignName: '', audience: 'Customers'
});
const typeLabel = (type: string) => ({
  appreciation: 'Appreciation', christmas: 'Christmas', birthday: 'Birthday',
  'new-year': 'New Year', 'thank-you': 'Thank you', milestone: 'Milestone', business: 'Business'
}[type] || type);
const formatDate = (value: string) => new Date(value + (value.length === 10 ? 'T12:00:00' : '')).toLocaleDateString('en', { day: 'numeric', month: 'short', year: 'numeric' });
const uid = (prefix: string) => prefix + '-' + Math.random().toString(36).slice(2, 9);
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] || c));
const coverClass = (theme: string) => 'cover cover-' + (theme || 'linen');

function App() {
  const publicValue = readFragmentPayload<unknown>('share');
  if (isValidPublicExperience(publicValue)) return <PublicSharePage share={publicValue}/>;
  const inviteValue = readFragmentPayload<unknown>('invite');
  if (isValidCircleInvite(inviteValue)) return <InviteLanding invite={inviteValue}/>;
  return <WorkspaceApp/>;
}

function PublicSharePage({ share }: { share: PublicExperiencePayload }) {
  const [copied, setCopied] = useState(false);
  const copyCurrentLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      setCopied(false);
    }
  };
  return <main className="public-share-shell">
    <header className="public-share-brand"><span className="brand-mark">✳</span><div><strong>a year <em>of</em> us</strong><small>EVERY MOMENT. EVERY PERSON.</small></div></header>
    <article className={`${coverClass(share.theme)} public-share-card`}>
      <span className="cover-label">A YEAR OF US · {share.experienceType.toUpperCase()}</span>
      <span className="preview-recipient">FOR {share.recipient.toUpperCase()}</span>
      <h1>{share.title}</h1>
      <p>{share.message}</p>
      <span className="cover-foot">SHARED WITH APPRECIATION</span>
    </article>
    <p className="public-share-note">A personal keepsake shared through A Year of Us. This page contains the words in the link; it does not expose the sender’s private workspace.</p>
    <div className="public-share-actions"><button className="btn btn-dark" onClick={copyCurrentLink}><Copy size={15}/>{copied ? 'Link copied' : 'Copy this link'}</button><a className="btn btn-outline" href={window.location.pathname}>Explore A Year of Us <ArrowRight size={15}/></a></div>
    <footer className="public-share-footer">A personal project in collaboration with <strong>The TechSpace</strong></footer>
  </main>;
}

function InviteLanding({ invite }: { invite: CircleInvitePayload }) {
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [memberName, setMemberName] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [signatureState, setSignatureState] = useState<'checking'|'verified'|'legacy'|'invalid'>('checking');
  useEffect(() => {
    loadWorkspace().then(saved => setWorkspace(saved || createEmptyWorkspace())).catch(error => setMessage(error instanceof Error ? error.message : 'Could not open local workspace.'));
    if (invite.signature && invite.signer) verifySignedPayload(invite).then(result => setSignatureState(result.valid ? 'verified' : 'invalid')).catch(() => setSignatureState('invalid'));
    else setSignatureState('legacy');
  }, [invite]);
  const acceptInvite = async () => {
    if (!workspace || !memberName.trim()) return setMessage('Add your name to join this shared space.');
    if (workspace.sharedSpaces.some(space => space.id === invite.circleId)) {
      setMessage('This shared space is already in your workspace. Open A Year of Us to continue.');
      return;
    }
    const now = new Date().toISOString();
    const localMemberId = uid('member');
    const circle = workspace.circles.find(item => item.id === invite.circleId);
    const sharedSpace: SharedSpace = {
      id: invite.circleId, circleId: invite.circleId, name: invite.name, description: invite.description,
      theme: invite.theme, ownerName: invite.ownerName, role: invite.role, localMemberId,
      members: [
        { id: `owner-${invite.circleId}`, name: invite.ownerName, role: 'owner', joinedAt: invite.issuedAt },
        { id: localMemberId, name: memberName.trim(), role: invite.role, joinedAt: now },
      ], contributions: [], createdAt: now, updatedAt: now,
    };
    const next: Workspace = {
      ...workspace,
      sharedSpaces: [...workspace.sharedSpaces, sharedSpace],
      circles: circle ? workspace.circles : [{
        id: invite.circleId, name: invite.name, description: invite.description,
        members: 2, contributions: 0, status: 'Joined · offline collaboration', theme: invite.theme, demo: false,
      }, ...workspace.circles],
    };
    setBusy(true);
    try {
      await saveWorkspace(next);
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
      window.location.reload();
    } catch {
      setBusy(false);
      setMessage('Could not save this invitation on this device. Check browser storage and try again.');
    }
  };
  return <main className="invite-shell">
    <div className="invite-card">
      <div className="invite-mark"><UsersRound size={25}/></div>
      <span className="eyebrow-small">YOU HAVE BEEN INVITED</span>
      <h1>Join {invite.name}</h1>
      <p>{invite.description || 'A shared space for the people and moments that matter.'}</p>
      <div className="invite-meta"><span><Crown size={14}/> Hosted by {invite.ownerName}</span><span>{invite.role === 'viewer' ? <Eye size={14}/> : <MessageSquare size={14}/>} {invite.role === 'viewer' ? 'View access' : 'Can contribute'}</span></div>
      <label className="invite-name-label">Your display name<input value={memberName} onChange={event => setMemberName(event.target.value)} placeholder="Enter your name" maxLength={80}/></label>
      <button className="btn btn-dark invite-accept" disabled={!workspace || busy || signatureState === 'checking' || signatureState === 'invalid'} onClick={acceptInvite}>{busy ? 'Joining…' : 'Accept invitation'} <ArrowRight size={15}/></button>
      {message && <p className="invite-message" role="status">{message}</p>}
      {signatureState === 'verified' && <p className="signature-status verified">Signed invitation verified. Fingerprint: {invite.signer?.fingerprint}</p>}
      {signatureState === 'legacy' && <p className="signature-status">Older unsigned invitation. Confirm the sender with them directly before joining.</p>}
      {signatureState === 'invalid' && <p className="signature-status invalid">This invitation signature is invalid. Do not join from this link.</p>}
      <p className="invite-disclaimer"><LockKeyhole size={13}/> A valid signature detects changes and proves control of the included key; it does not verify a real-world identity. In no-server mode, role restrictions are not enforced by a trusted service. Do not use this for confidential material.</p>
      <a href={window.location.pathname} className="invite-back">Open my own A Year of Us workspace</a>
    </div>
  </main>;
}

function WorkspaceApp() {
  const [data, setData] = useState<Workspace | null>(null);
  const [storageError, setStorageError] = useState('');
  const [activePersonId, setActivePersonId] = useState('');
  const [page, setPage] = useState<Page>('home');
  const [modal, setModal] = useState<Modal>(null);
  const [active, setActive] = useState<Experience | null>(null);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState('All');
  const [toast, setToast] = useState('');
  const [online, setOnline] = useState(navigator.onLine);
  const [menuOpen, setMenuOpen] = useState(false);
  const [form, setForm] = useState<FormState>(initialForm);
  const [photo, setPhoto] = useState('');
  const [activeSpaceId, setActiveSpaceId] = useState('');
  const [contributionAuthor, setContributionAuthor] = useState('');
  const [contributionTitle, setContributionTitle] = useState('');
  const [contributionMessage, setContributionMessage] = useState('');
  const [remotePushSubscribed, setRemotePushSubscribed] = useState(false);
  const [remotePushBusy, setRemotePushBusy] = useState(false);
  const photoRef = useRef<HTMLInputElement>(null);
  const importRef = useRef<HTMLInputElement>(null);
  const contributionImportRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let mounted = true;
    getExistingRemotePushSubscription().then(subscription => { if (mounted) setRemotePushSubscribed(Boolean(subscription)); });
    loadWorkspace().then(saved => { if (mounted) setData(saved || createEmptyWorkspace()); }).catch(error => { if (mounted) setStorageError(error instanceof Error ? error.message : 'The local workspace could not be opened.'); });
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      mounted = false;
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (!data || storageError) return;
    const timer = window.setTimeout(() => {
      saveWorkspace(data).catch((error) => setToast(error instanceof Error ? `Could not save locally: ${error.message}` : 'Could not save locally. Export a backup and check device storage.'));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [data, storageError]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3200);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (!data?.notificationSettings?.enabled || typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
    const checkLocalReminders = () => {
      const now = new Date();
      const today = [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'), String(now.getDate()).padStart(2, '0')].join('-');
      const [hours, minutes] = (data.notificationSettings.time || '09:00').split(':').map(Number);
      if (now.getHours() < (hours || 0) || (now.getHours() === (hours || 0) && now.getMinutes() < (minutes || 0))) return;
      const delivered = data.notificationSettings.lastDelivered || {};
      const due: Array<{ id: string; title: string; person?: string }> = [];
      data.occasions.forEach(item => {
        if (occursOnDate(item.date, item.recurrence || 'none', now) && delivered[item.id] !== today && item.reminderEnabled !== false) due.push({ id: item.id, title: item.title, person: item.person });
      });
      data.people.filter(item => item.birthday && occursOnDate(item.birthday, 'yearly', now)).forEach(person => {
        const key = `birthday-${person.id}`;
        if (delivered[key] !== today) due.push({ id: key, title: `${person.name}'s birthday`, person: person.role || person.group });
      });
      data.celebrations.filter(item => item.date === today).forEach(item => {
        const key = `celebration-${item.id}`;
        if (delivered[key] !== today) due.push({ id: key, title: item.title, person: item.type });
      });
      const dueLetters = data.letters.filter(letter => letter.status.startsWith('Scheduled') && letter.scheduled === today && letter.reminderSentAt !== today);
      due.forEach(item => { void showLocalNotification('A moment worth remembering', `${item.title}${item.person ? ` · ${item.person}` : ''} is today.`, `occasion-${item.id}-${today}`); });
      dueLetters.forEach(letter => { void showLocalNotification('A letter is ready for you', `${letter.title} · For ${letter.recipient}`, `letter-${letter.id}-${today}`); });
      if (!due.length && !dueLetters.length) return;
      setData(current => current ? {
        ...current,
        letters: current.letters.map(letter => dueLetters.some(item => item.id === letter.id) ? { ...letter, reminderSentAt: today } : letter),
        notificationSettings: {
          ...current.notificationSettings,
          lastDelivered: { ...current.notificationSettings.lastDelivered, ...Object.fromEntries(due.map(item => [item.id, today])) }
        }
      } : current);
    };
    checkLocalReminders();
    const timer = window.setInterval(checkLocalReminders, 60_000);
    return () => window.clearInterval(timer);
  }, [data?.occasions, data?.people, data?.celebrations, data?.letters, data?.notificationSettings]);

  const counts = useMemo(() => {
    if (!data) return { total: 0, people: 0, memories: 0, experiences: 0, unread: 0 };
    return {
      total: data.people.length + data.experiences.length + data.memories.length + data.occasions.length + data.circles.length + data.letters.length + data.inbox.length + data.campaigns.length + data.templates.length + data.albums.length + data.folders.length + data.mediaAssets.length + data.celebrations.length + data.journalEntries.length + data.designs.length,
      people: data.people.length, memories: data.memories.length,
      experiences: data.experiences.length, unread: data.inbox.filter(x => x.unread).length
    };
  }, [data]);

  const notify = (message: string) => setToast(message);
  const updateData = (patch: Partial<Workspace>) => setData(current => current ? { ...current, ...patch } : current);
  const openCreate = (kind: Modal = 'experience', type = 'appreciation', preset: Partial<FormState> = {}) => {
    setActivePersonId('');
    setForm({ ...initialForm(), type, ...preset });
    setPhoto('');
    setModal(kind);
  };
  const setNav = (id: Page) => { setPage(id); setSearch(''); setFilter('All'); setMenuOpen(false); };

  const saveExperience = () => {
    if (!data || !form.title.trim() || !form.message.trim()) return notify('Add a title and message before saving.');
    const item: Experience = {
      id: uid('experience'), type: form.type, title: form.title.trim(), recipient: form.recipient.trim() || 'Someone special',
      message: form.message.trim(), date: form.date, status: 'Draft', theme: form.theme,
      favorite: false, demo: false, photo, signature: 'With appreciation'
    };
    updateData({ experiences: [item, ...data.experiences] }); setModal(null); notify('Your experience has been saved on this device.');
  };
  const savePerson = () => {
    if (!data || !form.name.trim()) return notify('Please add a name.');
    const existing = data.people.find(item => item.id === activePersonId);
    const person: Person = {
      id: existing?.id || uid('person'), name: form.name.trim(), group: form.group, role: form.role, email: existing?.email || '', birthday: form.birthday,
      note: form.note.trim(), initials: form.name.trim().split(' ').map(s => s[0]).join('').slice(0, 2).toUpperCase(),
      color: existing?.color || 'sage', demo: false
    };
    updateData({ people: [person, ...data.people.filter(item => item.id !== person.id)] }); setActivePersonId(''); setModal(null); notify(existing ? 'Person details updated.' : 'Person added to My People.');
  };
  const saveMemory = () => {
    if (!data || !form.title.trim()) return notify('Give this memory a title.');
    const item: Memory = {
      id: uid('memory'), title: form.title.trim(), date: form.date, category: form.category,
      caption: form.message.trim() || 'A moment worth keeping.', theme: form.theme,
      people: form.person ? form.person.split(',').map(x => x.trim()).filter(Boolean) : [], photo, demo: false
    };
    updateData({ memories: [item, ...data.memories] }); setModal(null); notify('Memory saved to your collection.');
  };
  const saveOccasion = () => {
    if (!data || !form.title.trim()) return notify('Add an occasion name.');
    const daysAway = Math.max(0, Math.ceil((new Date(form.date).getTime() - Date.now()) / 86400000));
    const item: Occasion = { id: uid('occasion'), title: form.title.trim(), date: form.date, person: form.person || 'Personal', type: form.category, daysAway, demo: false };
    updateData({ occasions: [item, ...data.occasions] }); setModal(null); notify('Occasion added to your calendar.');
  };
  const saveCircle = () => {
    if (!data || !form.circleName.trim()) return notify('Give your Circle a name.');
    const now = new Date().toISOString();
    const id = uid('circle');
    const localMemberId = uid('member');
    const circle = { id, name: form.circleName.trim(), description: form.description.trim() || 'A private space for shared moments.', members: 1, contributions: 0, status: 'Offline collaboration ready', theme: form.theme, demo: false };
    const sharedSpace: SharedSpace = {
      id, circleId: id, name: circle.name, description: circle.description, theme: circle.theme,
      ownerName: data.workspaceName || 'Circle owner', role: 'owner', localMemberId,
      members: [{ id: localMemberId, name: data.workspaceName || 'Circle owner', role: 'owner', joinedAt: now }],
      contributions: [], createdAt: now, updatedAt: now,
    };
    updateData({ circles: [circle, ...data.circles], sharedSpaces: [sharedSpace, ...data.sharedSpaces] });
    setActiveSpaceId(id); setModal(null); setPage('circles');
    notify('Circle created with offline invitations and contribution-pack collaboration.');
  };
  const saveLetter = () => {
    if (!data || !form.title.trim() || !form.message.trim()) return notify('Add a title and write your letter.');
    updateData({ letters: [{ id: uid('letter'), title: form.title.trim(), recipient: form.recipient || 'My future self', scheduled: form.date, status: 'Draft · Local', excerpt: form.message.trim(), demo: false }, ...data.letters] });
    setModal(null); notify('Letter saved privately on this device.');
  };
  const saveCampaign = () => {
    if (!data || !form.campaignName.trim()) return notify('Add a campaign name.');
    updateData({ campaigns: [{ id: uid('campaign'), name: form.campaignName.trim(), audience: form.audience, recipients: 0, status: 'Local draft', date: new Date().toISOString().slice(0, 10), theme: form.theme, demo: false }, ...data.campaigns] });
    setModal(null); notify('Campaign draft created. Delivery requires a connected service.');
  };

  const uploadPhoto = (file?: File) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) return notify('Choose an image file.');
    if (file.size > 12 * 1024 * 1024) return notify('Choose an image under 12 MB.');
    const reader = new FileReader();
    reader.onload = () => {
      const img = new window.Image();
      img.onload = () => {
        const scale = Math.min(1, 1600 / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale); canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) return notify('Image processing is unavailable.');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        setPhoto(canvas.toDataURL('image/jpeg', 0.78)); notify('Image added to this draft.');
      };
      img.onerror = () => notify('This image could not be read.');
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  };
  const downloadFile = (name: string, content: string, mime = 'text/plain') => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a'); anchor.href = url; anchor.download = name; anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  const shareJsonOrDownload = async (name: string, content: string, title: string, text: string) => {
    const passphrase = window.prompt('Create a private Circle package passphrase (at least 12 characters). Share it separately with the intended recipient.');
    if (passphrase === null) return;
    const confirmation = window.prompt('Enter the Circle package passphrase again.');
    if (confirmation === null) return;
    if (passphrase !== confirmation) return notify('The passphrases did not match. Nothing was exported.');
    try {
      const encrypted = await encryptPackage(content, passphrase);
      const encryptedContent = JSON.stringify(encrypted);
      const secureName = name.replace(/\.json$/i, '.ayou');
      const file = new File([encryptedContent], secureName, { type: 'application/json' });
      try {
        if (navigator.share && navigator.canShare?.({ files: [file] })) {
          await navigator.share({ files: [file], title, text: `${text} The package is encrypted; share its passphrase separately.` });
          notify('Encrypted Circle package shared. Send its passphrase separately.');
          return;
        }
      } catch (error) {
        if (error instanceof Error && error.name === 'AbortError') return;
      }
      downloadFile(secureName, encryptedContent, 'application/json');
      notify('Encrypted Circle package downloaded. Send it and its passphrase separately to the intended recipient.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not encrypt this Circle package.'); }
  };
  const shareExperience = async (item: Experience) => {
    const text = item.title + '\nFor ' + item.recipient + '\n\n' + item.message + '\n\n— A Year of Us';
    try {
      if (navigator.share) await navigator.share({ title: item.title, text });
      else if (navigator.clipboard) { await navigator.clipboard.writeText(text); notify('Message copied. You can share it anywhere.'); }
      else notify('Use Download HTML to create a shareable keepsake file.');
    } catch { /* The user may dismiss the native share sheet. */ }
  };
  const sharePublicExperience = async (item: Experience) => {
    try {
      const payload: PublicExperiencePayload = {
        kind: 'public-experience', version: 1, title: item.title,
        recipient: item.recipient, message: item.message, experienceType: typeLabel(item.type),
        theme: themesList.some(theme => theme.id === item.theme) ? item.theme : 'linen',
        publishedAt: new Date().toISOString(),
      };
      const link = buildFragmentLink('share', payload as unknown as Record<string, unknown>);
      if (navigator.share) {
        await navigator.share({ title: item.title, text: 'A keepsake from A Year of Us', url: link });
        notify('Public keepsake link shared.');
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(link);
        notify('Public keepsake link copied. Anyone with the link can open it.');
      } else {
        downloadFile('a-year-of-us-public-link.txt', link, 'text/plain');
        notify('Public keepsake link saved as a text file.');
      }
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not create the public link.');
    }
  };
  const downloadExperience = (item: Experience) => {
    const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeHtml(item.title) + '</title><style>body{margin:0;background:#f6f2e9;color:#29352e;font-family:Georgia,serif;display:grid;place-items:center;min-height:100vh;padding:24px;box-sizing:border-box}.card{max-width:640px;width:100%;background:#fffdf8;padding:clamp(28px,7vw,68px);box-shadow:0 24px 80px #263d2918;border:1px solid #e6ddcb}.eyebrow{font:11px Arial;letter-spacing:.22em;text-transform:uppercase;color:#9a8057}.title{font-size:clamp(30px,6vw,54px);line-height:1.12;margin:24px 0}.message{font:17px/1.8 Arial;color:#5e655f;white-space:pre-wrap}.recipient{font:12px Arial;letter-spacing:.12em;text-transform:uppercase;color:#879186}.footer{margin-top:48px;color:#9a8057;font:12px Arial;letter-spacing:.15em}</style><main class="card"><div class="eyebrow">A Year of Us · ' + escapeHtml(typeLabel(item.type)) + '</div><div class="recipient">For ' + escapeHtml(item.recipient) + '</div><h1 class="title">' + escapeHtml(item.title) + '</h1><p class="message">' + escapeHtml(item.message) + '</p><div class="footer">EVERY MOMENT. EVERY PERSON.</div></main></html>';
    downloadFile('a-year-of-us-' + item.id + '.html', html, 'text/html');
    notify('A standalone keepsake page has been downloaded.');
  };
  const downloadExperienceImage = (item: Experience) => {
    const canvas = document.createElement('canvas');
    canvas.width = 1200;
    canvas.height = 1500;
    const ctx = canvas.getContext('2d');
    if (!ctx) return notify('Image export is unavailable in this browser.');
    const palettes: Record<string, { bg: string; ink: string; accent: string }> = {
      evergreen: { bg: '#e3ece2', ink: '#355646', accent: '#8da18c' },
      champagne: { bg: '#f1e6ce', ink: '#78613a', accent: '#bd9e65' },
      cranberry: { bg: '#f0e1de', ink: '#85575a', accent: '#b27e7b' },
      midnight: { bg: '#dfe6eb', ink: '#435a6c', accent: '#8098a7' },
      linen: { bg: '#ece8df', ink: '#6b675d', accent: '#a69b86' },
      terracotta: { bg: '#f0e1d5', ink: '#895d43', accent: '#b48463' }
    };
    const palette = palettes[item.theme] || palettes.linen;
    ctx.fillStyle = palette.bg;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const glow = ctx.createRadialGradient(950, 160, 20, 950, 160, 620);
    glow.addColorStop(0, '#ffffff75'); glow.addColorStop(1, '#ffffff00');
    ctx.fillStyle = glow; ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = palette.accent + '88'; ctx.lineWidth = 2;
    ctx.strokeRect(52, 52, 1096, 1396);
    ctx.strokeRect(72, 72, 1056, 1356);
    ctx.textAlign = 'center';
    ctx.fillStyle = palette.accent;
    ctx.font = '700 24px Arial';
    ctx.fillText('A YEAR OF US', 600, 220);
    ctx.font = '18px Arial';
    ctx.fillText(typeLabel(item.type).toUpperCase(), 600, 270);
    ctx.fillStyle = palette.ink;
    ctx.font = 'italic 30px Georgia';
    ctx.fillText('For ' + item.recipient, 600, 390);
    const titleWords = item.title.split(/\s+/);
    const titleLines: string[] = [];
    let titleLine = '';
    ctx.font = '600 66px Georgia';
    titleWords.forEach(word => {
      const next = titleLine ? titleLine + ' ' + word : word;
      if (ctx.measureText(next).width > 900 && titleLine) { titleLines.push(titleLine); titleLine = word; }
      else titleLine = next;
    });
    if (titleLine) titleLines.push(titleLine);
    let y = 560 - Math.max(0, titleLines.length - 1) * 42;
    titleLines.slice(0, 3).forEach(line => { ctx.fillText(line, 600, y); y += 82; });
    y += 50;
    ctx.font = '28px Arial';
    ctx.fillStyle = palette.ink;
    const words = item.message.split(/\s+/);
    const lines: string[] = [];
    let line = '';
    words.forEach(word => {
      const next = line ? line + ' ' + word : word;
      if (ctx.measureText(next).width > 850 && line) { lines.push(line); line = word; }
      else line = next;
    });
    if (line) lines.push(line);
    lines.slice(0, 8).forEach(text => { ctx.fillText(text, 600, y); y += 48; });
    ctx.fillStyle = palette.accent;
    ctx.font = '700 17px Arial';
    ctx.fillText('EVERY MOMENT  ·  EVERY PERSON  ·  EVERY REASON TO BE GRATEFUL', 600, 1320);
    const link = document.createElement('a');
    link.href = canvas.toDataURL('image/png');
    link.download = 'a-year-of-us-' + item.id + '.png';
    link.click();
    notify('A shareable PNG card has been created.');
  };

  const buildWorkspaceBackup = async () => {
    if (!data) throw new Error('The workspace is not ready.');
    const mediaPayloads: Array<{ id: string; dataUrl: string }> = [];
    let totalBytes = 0;
    for (const asset of data.mediaAssets) {
      const blob = await getMediaBlob(asset.id);
      if (!blob) continue;
      totalBytes += blob.size;
      if (totalBytes > 300 * 1024 * 1024) throw new Error('This workspace contains more than 300 MB of media. Export selected collections separately before creating a full backup.');
      mediaPayloads.push({ id: asset.id, dataUrl: await readFileAsDataUrl(blob) });
    }
    return { format: 'a-year-of-us-backup', version: 3, exportedAt: new Date().toISOString(), workspace: data, mediaPayloads };
  };
  const exportWorkspace = async () => {
    if (!data) return;
    const passphrase = window.prompt('Create a backup passphrase (at least 12 characters). Keep it separate from the backup file.');
    if (passphrase === null) return;
    const confirmation = window.prompt('Enter the backup passphrase again to confirm it.');
    if (confirmation === null) return;
    if (passphrase !== confirmation) return notify('The passphrases did not match. Nothing was exported.');
    try {
      const backup = await buildWorkspaceBackup();
      const encrypted = await encryptPackage(JSON.stringify(backup), passphrase);
      downloadFile(`a-year-of-us-encrypted-backup-${new Date().toISOString().slice(0, 10)}.ayou`, JSON.stringify(encrypted), 'application/json');
      notify(`Encrypted backup exported with ${backup.mediaPayloads.length} media file(s). Keep the passphrase safe; it cannot be recovered.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not export the encrypted workspace backup.'); }
  };
  const exportWorkspacePlain = async () => {
    if (!data || !window.confirm('This backup is NOT encrypted. Anyone who obtains the file can read its contents. Export it only to a location you control. Continue?')) return;
    try {
      const backup = await buildWorkspaceBackup();
      downloadFile(`a-year-of-us-unencrypted-backup-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(backup), 'application/json');
      notify(`Unencrypted backup exported with ${backup.mediaPayloads.length} media file(s). Protect the file carefully.`);
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not export the workspace backup.'); }
  };
  const importWorkspace = (file?: File) => {
    if (!file) return;
    if (file.size > 400 * 1024 * 1024) return notify('The selected package exceeds the 400 MB import limit. Export smaller albums or media groups and try again.');
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        let parsed: any = JSON.parse(String(reader.result));
        if (isEncryptedPackage(parsed)) {
          const passphrase = window.prompt('Enter the passphrase used to encrypt this A Year of Us package.');
          if (passphrase === null) return;
          parsed = JSON.parse(await decryptPackage(parsed, passphrase));
        }
        if (parsed?.format === 'a-year-of-us-contribution-pack' && parsed.version === 1) {
          if (parsed.signature) { const signature = await verifySignedPayload(parsed); if (!signature.valid) throw new Error(signature.reason || 'Contribution signature failed.'); }
          if (!data || typeof parsed.spaceId !== 'string' || !Array.isArray(parsed.contributions) || !parsed.member?.id || !parsed.member?.name || !['contributor', 'viewer'].includes(parsed.member.role)) {
            throw new Error('This is not a valid Circle contribution pack.');
          }
          const space = data.sharedSpaces.find(item => item.id === parsed.spaceId);
          if (!space) throw new Error('No matching shared space exists in this workspace. Import the invitation first.');
          if (space.role !== 'owner') throw new Error('Only the local space owner can import contribution packs.');
          if (parsed.member.role === 'viewer' && parsed.contributions.length > 0) throw new Error('A view-only member cannot submit contributions.');
          const accepted = parsed.contributions.slice(0, 500).filter((item: unknown) => {
            if (!item || typeof item !== 'object') return false;
            const value = item as Record<string, unknown>;
            return typeof value.id === 'string' && typeof value.title === 'string' && typeof value.message === 'string' && typeof value.createdAt === 'string';
          }).map((item: CircleContribution) => ({
            id: String(item.id).slice(0, 120), memberId: String(parsed.member.id).slice(0, 120), author: String(parsed.member.name).slice(0, 80),
            title: item.title.slice(0, 160), message: item.message.slice(0, 5000), createdAt: item.createdAt,
          }));
          const known = new Set(space.contributions.map(item => item.id));
          const incoming = accepted.filter((item: CircleContribution) => !known.has(item.id));
          const memberExists = space.members.some(member => member.id === parsed.member.id);
          const nextSpace: SharedSpace = { ...space, members: memberExists ? space.members : [...space.members, { id: String(parsed.member.id), name: String(parsed.member.name).slice(0, 80), role: parsed.member.role, joinedAt: String(parsed.exportedAt || new Date().toISOString()) }], contributions: [...space.contributions, ...incoming], updatedAt: new Date().toISOString() };
          const next: Workspace = { ...data, sharedSpaces: data.sharedSpaces.map(item => item.id === space.id ? nextSpace : item), circles: data.circles.map(circle => circle.id === space.circleId ? { ...circle, contributions: circle.contributions + incoming.length, members: Math.max(circle.members, nextSpace.members.length) } : circle), inbox: incoming.length ? [{ id: uid('inbox'), sender: String(parsed.member.name).slice(0, 80), title: `${incoming.length} new Circle contribution${incoming.length === 1 ? '' : 's'}`, message: `New contributions were added to ${space.name}.`, date: new Date().toISOString().slice(0, 10), kind: 'Circle update', unread: true, demo: false }, ...data.inbox] : data.inbox };
          setData(next);
          notify(incoming.length ? `${incoming.length} new contribution(s) imported${parsed.signature ? ' after signature verification' : ' (legacy unsigned pack)'}.` : 'No new contributions were found in this pack.');
          return;
        }
        if (parsed?.format === 'a-year-of-us-space-snapshot' && parsed.version === 1) {
          if (parsed.signature) { const signature = await verifySignedPayload(parsed); if (!signature.valid) throw new Error(signature.reason || 'Shared-space signature failed.'); }
          if (!data || !parsed.space || typeof parsed.space.id !== 'string' || !Array.isArray(parsed.space.members) || !Array.isArray(parsed.space.contributions)) throw new Error('This is not a valid shared-space update.');
          const current = data.sharedSpaces.find(item => item.id === parsed.space.id);
          if (!current) throw new Error('Join this Circle with its invitation link before importing shared updates.');
          const incomingContributions = parsed.space.contributions.slice(0, 1000).filter((item: unknown) => {
            if (!item || typeof item !== 'object') return false;
            const value = item as Record<string, unknown>;
            return typeof value.id === 'string' && typeof value.memberId === 'string' && typeof value.author === 'string' && typeof value.title === 'string' && typeof value.message === 'string' && typeof value.createdAt === 'string';
          }).map((item: CircleContribution) => ({ id: item.id.slice(0,120), memberId: item.memberId.slice(0,120), author: item.author.slice(0,80), title: item.title.slice(0,160), message: item.message.slice(0,5000), createdAt: item.createdAt }));
          const knownContributions = new Set(current.contributions.map(item => item.id));
          const mergedContributions = [...current.contributions, ...incomingContributions.filter((item: CircleContribution) => !knownContributions.has(item.id))];
          const knownMembers = new Set(current.members.map(member => member.id));
          const safeMembers = parsed.space.members.slice(0,100).filter((item: unknown) => { if (!item || typeof item !== 'object') return false; const value = item as Record<string, unknown>; return typeof value.id === 'string' && typeof value.name === 'string' && ['owner','contributor','viewer'].includes(String(value.role)) && typeof value.joinedAt === 'string'; });
          const mergedMembers = [...current.members, ...safeMembers.filter((member: {id:string}) => !knownMembers.has(member.id)).map((member: {id:string;name:string;role:'owner'|'contributor'|'viewer';joinedAt:string}) => ({ id:member.id.slice(0,120), name:member.name.slice(0,80), role:member.role, joinedAt:member.joinedAt }))];
          const mergedSpace: SharedSpace = { ...current, name: String(parsed.space.name || current.name).slice(0,120), description: String(parsed.space.description || current.description).slice(0,500), members: mergedMembers, contributions: mergedContributions, updatedAt: new Date().toISOString() };
          setData({ ...data, sharedSpaces: data.sharedSpaces.map(item => item.id === current.id ? mergedSpace : item), circles: data.circles.map(circle => circle.id === current.circleId ? { ...circle, members: Math.max(circle.members, mergedMembers.length), contributions: Math.max(circle.contributions, mergedContributions.length) } : circle) });
          notify(`Shared-space update imported${parsed.signature ? ' after signature verification' : ' (legacy unsigned update)'}.`);
          return;
        }
        const incoming = parsed.workspace || parsed;
        const migrated = migrateWorkspace(incoming);
        if (!migrated) throw new Error('The file is not a valid A Year of Us backup. Your current workspace was not changed.');
        if (data && !window.confirm('This backup will replace the current workspace after validation. Export your current data first. Continue?')) return;
        const mediaPayloads = Array.isArray(parsed.mediaPayloads) ? parsed.mediaPayloads : [];
        if (mediaPayloads.length > 5000) throw new Error('This backup contains too many media records. The workspace has not been changed.');
        const knownAssetIds = new Set(migrated.mediaAssets.map(asset => asset.id));
        const restoreIds: string[] = [];
        const previousMedia = new Map<string, Blob | null>();
        let restoredBytes = 0;
        try {
          for (const item of mediaPayloads) {
            if (!item || typeof item.id !== 'string' || !knownAssetIds.has(item.id) || typeof item.dataUrl !== 'string') continue;
            const dataMatch = /^data:(image\/(?:jpeg|png|webp|gif|avif)|video\/(?:mp4|webm|quicktime)|application\/pdf|text\/(?:plain|markdown));base64,([A-Za-z0-9+/]+=*)$/.exec(item.dataUrl);
            if (!dataMatch || item.dataUrl.length > 140 * 1024 * 1024) throw new Error('A media record in this backup has an unsupported or damaged format. The existing workspace was not changed.');
            restoredBytes += Math.floor(dataMatch[2].length * 0.75);
            if (restoredBytes > 300 * 1024 * 1024) throw new Error('The restored media exceeds the 300 MB safety limit. Import a smaller package.');
            if (previousMedia.has(item.id)) throw new Error('This backup contains duplicate media identifiers. The existing workspace was not changed.');
            previousMedia.set(item.id, await getMediaBlob(item.id));
            await restoreMediaBlob(item.id, item.dataUrl);
            restoreIds.push(item.id);
          }
        } catch (restoreError) {
          await Promise.allSettled(restoreIds.map(async id => {
            const previous = previousMedia.get(id);
            if (previous) await saveMediaBlob(id, previous);
            else await deleteMediaBlob(id);
          }));
          throw restoreError;
        }
        setData(migrated);
        notify(`Backup restored. ${restoreIds.length} media file(s) were recovered.`);
      } catch (error) { notify(error instanceof Error ? error.message : 'Could not import this file.'); }
    };
    reader.readAsText(file);
  };
  const clearDemo = () => {
    if (!window.confirm('Remove the sample workspace and start with an empty personal space? Export a backup first if you want to keep this sample content.')) return;
    setData(createEmptyWorkspace()); notify('Sample content removed. Your personal workspace is ready.');
  };
  const openPreview = (item: Experience) => { setActive(item); setModal('preview'); };

  const filteredExperiences = useMemo(() => data?.experiences.filter(x =>
    (filter === 'All' || typeLabel(x.type) === filter) &&
    (x.title + ' ' + x.recipient + ' ' + x.message).toLowerCase().includes(search.toLowerCase())
  ) || [], [data, filter, search]);
  const filteredPeople = useMemo(() => data?.people.filter(p => (p.name + ' ' + p.group + ' ' + p.role).toLowerCase().includes(search.toLowerCase())) || [], [data, search]);
  const filteredMemories = useMemo(() => data?.memories.filter(m => (m.title + ' ' + m.caption + ' ' + m.category).toLowerCase().includes(search.toLowerCase())) || [], [data, search]);

  const navButton = (item: { id: Page; label: string; icon: LucideIcon }) => {
    const Icon = item.icon;
    return <button key={item.id} className={'nav-item ' + (page === item.id ? 'active' : '')} onClick={() => setNav(item.id)}><Icon size={17}/><span>{item.label}</span>{item.id === 'inbox' && counts.unread > 0 ? <em>{counts.unread}</em> : null}</button>;
  };
  const experienceCard = (item: Experience) => (
    <article className="experience-card" key={item.id}>
      <button className={coverClass(item.theme) + ' mini-cover'} onClick={() => openPreview(item)} aria-label={'Preview ' + item.title}>
        <span className="cover-ornament">✳</span><span className="cover-label">A YEAR OF US</span><span className="cover-title">{item.title}</span><span className="cover-foot">{item.recipient}</span>
      </button>
      <div className="experience-info"><div className="row-between"><span className="eyebrow-small">{typeLabel(item.type)}</span><button className="icon-button tiny" onClick={() => updateData({ experiences: data!.experiences.map(e => e.id === item.id ? { ...e, favorite: !e.favorite } : e) })} aria-label="Toggle favourite"><Star size={15} fill={item.favorite ? 'currentColor' : 'none'} className={item.favorite ? 'gold-icon' : ''}/></button></div><h3>{item.title}</h3><p>For {item.recipient}</p><div className="row-between"><span className="muted tiny-text">{formatDate(item.date)}</span><button className="text-button" onClick={() => openPreview(item)}>Open <ArrowRight size={13}/></button></div></div>
    </article>
  );
  const personCard = (person: Person) => (
    <article className="person-card" key={person.id}><div className={'avatar avatar-' + person.color}>{person.initials}</div><div className="person-meta"><strong>{person.name}</strong><span>{person.role} · {person.group}{person.birthday ? ` · Birthday ${formatDate(person.birthday)}` : ''}</span><small>{person.note}</small></div><button className="icon-button" onClick={() => { setActivePersonId(person.id); setForm({ ...initialForm(), name: person.name, group: person.group, role: person.role, birthday: person.birthday, note: person.note }); setModal('person'); }} aria-label={'Edit ' + person.name}><Settings size={15}/></button><button className="icon-button" onClick={() => openCreate('experience', 'appreciation', { recipient: person.name })} aria-label={'Create appreciation for ' + person.name}><Heart size={16}/></button></article>
  );
  const statCard = (label: string, value: number, Icon: LucideIcon, tone: string, note: string) => <div className="stat-card"><div className={'stat-icon ' + tone}><Icon size={18}/></div><div><span>{label}</span><strong>{value.toLocaleString()}</strong><small>{note}</small></div></div>;

  const startCollaboration = (circle: Workspace['circles'][number]) => {
    if (!data) return;
    const existing = data.sharedSpaces.find(space => space.circleId === circle.id);
    if (existing) { setActiveSpaceId(existing.id); return; }
    const now = new Date().toISOString();
    const localMemberId = uid('member');
    const space: SharedSpace = {
      id: circle.id, circleId: circle.id, name: circle.name, description: circle.description,
      theme: circle.theme, ownerName: data.workspaceName || 'Circle owner', role: 'owner', localMemberId,
      members: [{ id: localMemberId, name: data.workspaceName || 'Circle owner', role: 'owner', joinedAt: now }],
      contributions: [], createdAt: now, updatedAt: now,
    };
    updateData({ sharedSpaces: [space, ...data.sharedSpaces], circles: data.circles.map(item => item.id === circle.id ? { ...item, status: 'Offline collaboration ready' } : item) });
    setActiveSpaceId(space.id);
    notify('Offline collaboration is ready. Invite people and exchange contribution packs.');
  };

  const inviteToSpace = async (space: SharedSpace, role: 'contributor' | 'viewer') => {
    try {
      const payload: CircleInvitePayload = {
        kind: 'circle-invite', version: 1, circleId: space.circleId, name: space.name,
        description: space.description, theme: space.theme, ownerName: space.ownerName,
        role, issuedAt: new Date().toISOString(),
      };
      const signedInvite = await signPayload(payload as unknown as Record<string, unknown>);
      const link = buildFragmentLink('invite', signedInvite as unknown as Record<string, unknown>);
      const label = role === 'viewer' ? 'view-only' : 'contributor';
      if (navigator.share) {
        await navigator.share({ title: `Join ${space.name}`, text: `You are invited as a ${label} to this A Year of Us Circle.`, url: link });
        notify('Circle invitation shared.');
      } else if (navigator.clipboard) {
        await navigator.clipboard.writeText(link);
        notify(`${label[0].toUpperCase()}${label.slice(1)} invitation link copied.`);
      } else {
        downloadFile(`a-year-of-us-${space.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-invite.txt`, link, 'text/plain');
        notify('Invitation link saved as a text file.');
      }
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not create this invitation.'); }
  };

  const addSpaceContribution = (space: SharedSpace) => {
    if (!data || space.role === 'viewer') return notify('This invitation is view-only.');
    if (!contributionTitle.trim() || !contributionMessage.trim()) return notify('Add a title and a message for your contribution.');
    const item: CircleContribution = {
      id: uid('contribution'), memberId: space.localMemberId,
      author: contributionAuthor.trim() || data.workspaceName || 'Circle member',
      title: contributionTitle.trim().slice(0, 160), message: contributionMessage.trim().slice(0, 5000),
      createdAt: new Date().toISOString(),
    };
    updateData({
      sharedSpaces: data.sharedSpaces.map(current => current.id === space.id ? { ...current, contributions: [item, ...current.contributions], updatedAt: item.createdAt } : current),
      circles: data.circles.map(circle => circle.id === space.circleId ? { ...circle, contributions: circle.contributions + 1 } : circle),
    });
    setContributionTitle(''); setContributionMessage('');
    notify('Contribution saved on this device. Export a contribution pack to send it to the Circle owner.');
  };

  const exportSpaceContributions = async (space: SharedSpace) => {
    try {
      const member = space.members.find(item => item.id === space.localMemberId);
      const pack = makeContributionPack(space, contributionAuthor.trim() || member?.name || data?.workspaceName || 'Circle member');
      const signed = await signPayload(pack as unknown as Record<string, unknown>);
      const filename = `a-year-of-us-${space.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-contributions.ayou`;
      // shareJsonOrDownload performs the single AES-GCM encryption step and
      // confirms the passphrase once; do not pre-encrypt the signed payload.
      await shareJsonOrDownload(filename, JSON.stringify(signed), `Updates for ${space.name}`, 'Encrypted, signed Circle contribution package. Share the passphrase separately.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not export the Circle contribution package.'); }
  };

  const exportSharedSpaceUpdate = async (space: SharedSpace) => {
    try {
      const pack = makeSpaceSnapshotPack(space);
      const signed = await signPayload(pack as unknown as Record<string, unknown>);
      const filename = `a-year-of-us-${space.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-shared-update.ayou`;
      // The shared helper prompts for and applies encryption exactly once.
      await shareJsonOrDownload(filename, JSON.stringify(signed), `Shared update: ${space.name}`, 'Encrypted, signed Circle update. Share the passphrase separately.');
    } catch (error) { notify(error instanceof Error ? error.message : 'Could not export the shared update.'); }
  };

  const enableLocalReminders = async () => {
    if (!data) return;
    const permission = await requestLocalNotificationPermission();
    if (permission === 'unsupported') return notify('This browser does not support notifications.');
    if (permission !== 'granted') return notify('Notification permission was not granted. Check your browser or device settings.');
    updateData({ notificationSettings: { ...data.notificationSettings, enabled: true } });
    await showLocalNotification('A Year of Us is ready', 'Local occasion reminders are enabled on this device.', 'a-year-of-us-test');
    notify('Local reminders enabled on this device.');
  };

  const disableLocalReminders = () => {
    if (!data) return;
    updateData({ notificationSettings: { ...data.notificationSettings, enabled: false } });
    notify('Local reminders paused on this device.');
  };

  const updateReminderTime = (time: string) => {
    if (!data) return;
    updateData({ notificationSettings: { ...data.notificationSettings, time } });
  };

  const enableRemotePush = async () => {
    setRemotePushBusy(true);
    try {
      const result = await subscribeForRemotePush();
      setRemotePushSubscribed(true);
      if (result.registeredWithSender) {
        notify('This device is subscribed and registered with the configured push sender.');
      } else {
        const exported = await exportRemotePushSubscription();
        if (exported) downloadFile('a-year-of-us-push-subscription.json', exported, 'application/json');
        notify('Device subscription created and exported. A compatible push sender must register it before remote delivery can begin.');
      }
    } catch (error) {
      const existing = await getExistingRemotePushSubscription();
      setRemotePushSubscribed(Boolean(existing));
      notify(error instanceof Error ? error.message : 'Could not enable remote push on this device.');
    } finally {
      setRemotePushBusy(false);
    }
  };

  const exportPushSubscription = async () => {
    const exported = await exportRemotePushSubscription();
    if (!exported) return notify('There is no active Web Push subscription on this device.');
    downloadFile('a-year-of-us-push-subscription.json', exported, 'application/json');
    notify('Push subscription exported. Keep the file private; it identifies this device endpoint.');
  };

  const disableRemotePush = async () => {
    setRemotePushBusy(true);
    try {
      await unsubscribeFromRemotePush();
      setRemotePushSubscribed(false);
      notify('This browser has been unsubscribed from Web Push.');
    } catch {
      notify('Could not remove this device subscription. Try again from the same browser.');
    } finally {
      setRemotePushBusy(false);
    }
  };

  const renderHome = () => <>
    <section className="hero-panel"><div className="hero-copy"><span className="hero-kicker"><Sparkles size={13}/> A SPACE FOR WHAT MATTERS</span><h1>Make room for<br/><em>the meaningful.</em></h1><p>Keep the people close, the memories alive and the little moments beautifully remembered.</p><div className="hero-actions"><button className="btn btn-gold" onClick={() => openCreate('experience', 'appreciation')}><Heart size={16}/> Create an appreciation</button><button className="btn btn-glass" onClick={() => setNav('memories')}>Explore memories <ArrowRight size={15}/></button></div></div><div className="hero-art" aria-hidden="true"><div className="sun-orb"/><div className="art-ring ring-one"/><div className="art-ring ring-two"/><div className="art-card card-back"><span>THE LITTLE THINGS</span><i>stay with us.</i></div><div className="art-card card-front"><span>WITH GRATITUDE</span><strong>Thank you<br/>for being here.</strong><small>EVERY MOMENT · EVERY PERSON</small></div><div className="art-spark spark-one">✳</div><div className="art-spark spark-two">✧</div></div><div className="hero-number">NO. 01 <span>—</span> A LIVING COLLECTION</div></section>
    {data?.demoMode && <div className="demo-strip"><Info size={15}/><span><strong>Sample workspace</strong> — this collection contains illustrative demo records, not real people or activity.</span><button onClick={clearDemo}>Start with my own data <ArrowRight size={13}/></button></div>}
    <section className="stats-grid">{statCard('People in your space', counts.people, Users, 'sage-bg', 'Relationships and contacts')}{statCard('Memories kept', counts.memories, BookHeart, 'rose-bg', 'Moments worth returning to')}{statCard('Created experiences', counts.experiences, FileHeart, 'gold-bg', 'Cards, notes and greetings')}{statCard('Waiting in your inbox', counts.unread, Inbox, 'blue-bg', 'Unread sample and saved notes')}</section>
    <section className="section-block"><div className="section-heading"><div><span className="eyebrow-small">A GOOD PLACE TO BEGIN</span><h2>Make something meaningful</h2><p>Small gestures can hold a lot of meaning.</p></div><button className="text-button" onClick={() => setNav('create')}>Explore all <ArrowRight size={14}/></button></div><div className="quick-grid">
      <button className="quick-card quick-appreciation" onClick={() => openCreate('experience', 'appreciation')}><span className="quick-icon"><Heart size={19}/></span><strong>Say thank you</strong><small>Create a personal appreciation</small><ArrowRight size={16}/></button>
      <button className="quick-card quick-greeting" onClick={() => openCreate('experience', 'christmas')}><span className="quick-icon"><Gift size={19}/></span><strong>Send a greeting</strong><small>Celebrate a special occasion</small><ArrowRight size={16}/></button>
      <button className="quick-card quick-memory" onClick={() => openCreate('memory')}><span className="quick-icon"><BookHeart size={19}/></span><strong>Keep a memory</strong><small>Save a moment worth keeping</small><ArrowRight size={16}/></button>
      <button className="quick-card quick-letter" onClick={() => openCreate('letter')}><span className="quick-icon"><Mail size={19}/></span><strong>Write a letter</strong><small>Leave something for tomorrow</small><ArrowRight size={16}/></button>
    </div></section>
    <div className="two-column"><section className="section-block panel"><div className="section-heading compact"><div><span className="eyebrow-small">FROM YOUR COLLECTION</span><h2>Recently created</h2></div><button className="icon-button" onClick={() => setNav('appreciation')}><ArrowRight size={17}/></button></div><div className="recent-list">{data?.experiences.slice(0, 4).map(item => <div className="recent-row" key={item.id}><div className={'recent-mark mark-' + item.theme}><Heart size={16}/></div><div className="recent-copy"><strong>{item.title}</strong><span>For {item.recipient} · {typeLabel(item.type)}</span></div><button className="icon-button" onClick={() => openPreview(item)}><ChevronRight size={17}/></button></div>)}</div></section>
    <section className="section-block panel upcoming-panel"><div className="section-heading compact"><div><span className="eyebrow-small">COMING UP</span><h2>Moments ahead</h2></div><button className="icon-button" onClick={() => setNav('calendar')}><ArrowRight size={17}/></button></div><div className="occasion-list">{data?.occasions.slice(0, 4).map(item => <div className="occasion-row" key={item.id}><div className="date-tile"><strong>{new Date(item.date + 'T12:00:00').getDate()}</strong><span>{new Date(item.date + 'T12:00:00').toLocaleDateString('en', { month: 'short' }).toUpperCase()}</span></div><div><strong>{item.title}</strong><span>{item.person} · {item.daysAway} days away</span></div></div>)}</div></section></div>
    <section className="section-block circle-banner"><div className="circle-banner-icon"><UsersRound size={22}/></div><div><span className="eyebrow-small">GOOD THINGS ARE BETTER TOGETHER</span><h2>Make a little room for everyone.</h2><p>Bring people together to build a shared collection of appreciation and memories.</p></div><button className="btn btn-dark" onClick={() => openCreate('circle')}>Create a Circle <ArrowRight size={15}/></button></section>
  </>;

  const renderExperiences = (mode: 'appreciation' | 'greetings') => {
    const items = mode === 'appreciation' ? filteredExperiences.filter(x => ['appreciation', 'thank-you'].includes(x.type)) : filteredExperiences.filter(x => !['appreciation', 'thank-you'].includes(x.type));
    return <><div className="page-intro"><div><span className="eyebrow-small">YOUR CREATIONS</span><h1>{pageTitles[page]}</h1><p>Thoughtful words, beautifully kept. Everything you create stays in your personal workspace.</p></div><button className="btn btn-dark" onClick={() => openCreate('experience', mode === 'greetings' ? 'christmas' : 'appreciation')}><Plus size={16}/> Create new</button></div><div className="filter-row">{['All', 'Appreciation', 'Christmas', 'Birthday', 'New Year', 'Thank you', 'Milestone'].map(f => <button className={'filter-chip ' + (filter === f ? 'selected' : '')} key={f} onClick={() => setFilter(f)}>{f}</button>)}</div>{items.length ? <div className="experience-grid">{items.map(experienceCard)}</div> : <EmptyState title="Nothing here yet" text="Create your first experience or change your filters." action="Create an experience" onClick={() => openCreate('experience')}/>}</>;
  };
  const renderPeople = () => <><div className="page-intro"><div><span className="eyebrow-small">RELATIONSHIPS, NOT JUST CONTACTS</span><h1>{pageTitles.people}</h1><p>A private place for the people you want to remember and celebrate.</p></div><button className="btn btn-dark" onClick={() => openCreate('person')}><Plus size={16}/> Add a person</button></div><div className="people-summary"><div><strong>{data?.people.length || 0}</strong><span>People saved</span></div><div><strong>{new Set(data?.people.map(p => p.group)).size || 0}</strong><span>Relationship groups</span></div><div><strong>{data?.people.filter(p => p.birthday).length || 0}</strong><span>Dates recorded</span></div></div><div className="people-grid">{filteredPeople.map(personCard)}</div>{filteredPeople.length === 0 && <EmptyState title="No people found" text="Try another search or add someone important." action="Add a person" onClick={() => openCreate('person')}/>}</>;
  const renderMemories = () => <MemoryLibrary memories={data!.memories} albums={data!.albums} folders={data!.folders} mediaAssets={data!.mediaAssets} people={data!.people} designs={data!.designs} letters={data!.letters} journalEntries={data!.journalEntries} celebrations={data!.celebrations} onChange={patch => updateData(patch)} notify={notify}/>;
  const renderCalendar = () => <MomentsCalendar occasions={data!.occasions} people={data!.people} celebrations={data!.celebrations} onOccasionsChange={items => updateData({ occasions: items })} notify={notify}/>;
  const renderCreate = () => <><div className="page-intro"><div><span className="eyebrow-small">A THOUGHTFUL PLACE TO START</span><h1>Create something meaningful.</h1><p>Choose an experience. Make it yours. Keep it close or share it with someone.</p></div></div><div className="create-grid">
    {[
      { title: 'Appreciation', text: 'Tell someone what their presence means to you.', icon: Heart, theme: 'quick-appreciation', type: 'appreciation' },
      { title: 'Christmas greeting', text: 'Send a warm note for the season.', icon: Gift, theme: 'quick-greeting', type: 'christmas' },
      { title: 'New Year greeting', text: 'Welcome the next chapter with intention.', icon: Sparkles, theme: 'quick-memory', type: 'new-year' },
      { title: 'Birthday or milestone', text: 'Celebrate a person and their moment.', icon: CalendarHeart, theme: 'quick-letter', type: 'birthday' }
    ].map(x => { const I = x.icon; return <button key={x.title} className={'create-tile ' + x.theme} onClick={() => openCreate('experience', x.type)}><span className="quick-icon"><I size={21}/></span><h3>{x.title}</h3><p>{x.text}</p><span className="tile-link">Start creating <ArrowRight size={14}/></span></button>; })}
    <button className="create-tile" onClick={() => openCreate('memory')}><span className="quick-icon"><BookHeart size={21}/></span><h3>Save a memory</h3><p>Preserve a story, a photograph or a little detail.</p><span className="tile-link">Keep a moment <ArrowRight size={14}/></span></button>
    <button className="create-tile" onClick={() => openCreate('letter')}><span className="quick-icon"><Mail size={21}/></span><h3>Write a future letter</h3><p>Leave a note for yourself or someone you love.</p><span className="tile-link">Write a letter <ArrowRight size={14}/></span></button>
    <button className="create-tile" onClick={() => openCreate('circle')}><span className="quick-icon"><UsersRound size={21}/></span><h3>Start a Circle</h3><p>Create a local group collection for a shared moment.</p><span className="tile-link">Bring people together <ArrowRight size={14}/></span></button>
  </div></>;
  const renderCircles = () => {
    const selectedSpace = data?.sharedSpaces.find(space => space.id === activeSpaceId) || null;
    return <>
      <div className="page-intro"><div><span className="eyebrow-small">SHARED EXPERIENCES</span><h1>{pageTitles.circles}</h1><p>Invite people with a link, collect contributions offline, then exchange update packs when everyone is ready.</p></div><button className="btn btn-dark" onClick={() => openCreate('circle')}><Plus size={16}/> Create a Circle</button></div>
      <div className="collab-status-panel"><div className="collab-status-icon"><UsersRound size={20}/></div><div><strong>Offline collaboration is enabled</strong><span>Invitations travel as links. Contributions are exchanged as JSON packs. No Firebase account or live server is used.</span></div><div className="collab-status-tag">LOCAL + PORTABLE</div></div>
      <div className="circle-grid">{data?.circles.map(circle => {
        const space = data.sharedSpaces.find(item => item.circleId === circle.id);
        return <article className="circle-card" key={circle.id}>
          <div className={'circle-cover cover-' + circle.theme}><UsersRound size={28}/><span>{space?.members.length || circle.members} PEOPLE</span></div>
          <div className="circle-card-body"><span className="eyebrow-small">{space ? `${space.role.toUpperCase()} · OFFLINE COLLABORATION` : circle.status}</span><h3>{circle.name}</h3><p>{circle.description}</p>
            <div className="row-between"><span>{space?.contributions.length ?? circle.contributions} contributions</span><button className="text-button" onClick={() => space ? setActiveSpaceId(space.id) : startCollaboration(circle)}>{space ? 'Open shared space' : 'Enable collaboration'} <ArrowRight size={13}/></button></div>
          </div>
        </article>;
      })}</div>
      {selectedSpace && <section className="shared-space-panel">
        <div className="shared-space-heading"><div><span className="eyebrow-small">SHARED SPACE · {selectedSpace.role.toUpperCase()}</span><h2>{selectedSpace.name}</h2><p>{selectedSpace.description}</p></div><button className="icon-button" onClick={() => setActiveSpaceId('')} aria-label="Close shared space"><X size={18}/></button></div>
        <div className="shared-space-stats"><div><strong>{selectedSpace.members.length}</strong><span>Members on this copy</span></div><div><strong>{selectedSpace.contributions.length}</strong><span>Contributions on this copy</span></div><div><strong>{selectedSpace.role === 'owner' ? 'Full' : selectedSpace.role === 'contributor' ? 'Write' : 'Read'}</strong><span>Local permission</span></div></div>
        <div className="collab-invite-actions">{selectedSpace.role === 'owner' && <><button className="btn btn-dark" onClick={() => inviteToSpace(selectedSpace, 'contributor')}><UserPlus size={15}/> Invite contributor</button><button className="btn btn-outline" onClick={() => inviteToSpace(selectedSpace, 'viewer')}><Eye size={15}/> Invite viewer</button></>}<button className="btn btn-outline" onClick={() => exportSharedSpaceUpdate(selectedSpace)}><FileDown size={15}/> Export shared update</button><button className="btn btn-outline" onClick={() => contributionImportRef.current?.click()}><FileUp size={15}/> Import update pack</button><input ref={contributionImportRef} type="file" accept="application/json,.json,.ayou" hidden onChange={event => { importWorkspace(event.target.files?.[0]); event.currentTarget.value = ''; }}/></div>
        {selectedSpace.role !== 'viewer' && <div className="contribution-composer"><div><span className="eyebrow-small">ADD TO THE COLLECTION</span><h3>Leave something meaningful</h3></div><label>Your name<input value={contributionAuthor || selectedSpace.members.find(member => member.id === selectedSpace.localMemberId)?.name || ''} onChange={event => setContributionAuthor(event.target.value)} placeholder="Your display name" maxLength={80}/></label><label>Contribution title<input value={contributionTitle} onChange={event => setContributionTitle(event.target.value)} placeholder="A moment, message or memory" maxLength={160}/></label><label>Your message<textarea rows={3} value={contributionMessage} onChange={event => setContributionMessage(event.target.value)} placeholder="Write a note for everyone in this Circle..." maxLength={5000}/></label><button className="btn btn-dark" onClick={() => addSpaceContribution(selectedSpace)}><MessageSquare size={15}/> Save contribution</button></div>}
        <div className="shared-members"><div className="section-heading compact"><div><span className="eyebrow-small">PEOPLE IN THIS COPY</span><h3>Members</h3></div><span className="pill-soft">{selectedSpace.members.length} listed</span></div><div className="member-chip-list">{selectedSpace.members.map(member => <span className="member-chip" key={member.id}><span>{member.name.split(' ').map(part => part[0]).join('').slice(0, 2).toUpperCase()}</span><strong>{member.name}</strong><small>{member.role}</small></span>)}</div></div>
        <div className="shared-contributions"><div className="section-heading compact"><div><span className="eyebrow-small">COLLECTION ACTIVITY</span><h3>Contributions</h3></div><button className="btn btn-outline" onClick={() => exportSpaceContributions(selectedSpace)}><FileDown size={14}/> Export my updates</button></div>
          {selectedSpace.contributions.length ? <div className="contribution-list">{selectedSpace.contributions.slice().sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map(item => <article className="contribution-card" key={item.id}><div className="row-between"><strong>{item.title}</strong><span>{formatDate(item.createdAt.slice(0, 10))}</span></div><p>{item.message}</p><small>By {item.author}</small></article>)}</div> : <p className="helper-line">No contributions have arrived in this copy yet. Invite someone or add the first note.</p>}
        </div>
        <p className="helper-line"><LockKeyhole size={14}/> This is asynchronous collaboration: share the invite link, let members contribute on their own devices, then ask them to send their contribution packs back. Permission controls are convenience controls, not server-enforced security.</p>
      </section>}
    </>;
  };
  const renderLetters = () => <LettersJournal letters={data!.letters} journalEntries={data!.journalEntries} mediaAssets={data!.mediaAssets} onLettersChange={items => updateData({ letters: items })} onJournalChange={items => updateData({ journalEntries: items })} onMediaChange={items => updateData({ mediaAssets: items })} notify={notify}/>;
  const renderInbox = () => <>
    <div className="page-intro"><div><span className="eyebrow-small">NOTES, INVITATIONS & RESPONSES</span><h1>{pageTitles.inbox}</h1><p>A quiet place for the things people want you to see.</p></div><button className="btn btn-outline" onClick={() => updateData({ inbox: data!.inbox.map(x => ({ ...x, unread: false })) })}><Check size={15}/> Mark all read</button></div>
    <section className="notification-settings-card"><div className="notification-settings-icon"><BellRing size={21}/></div><div className="notification-settings-copy"><span className="eyebrow-small">ON-DEVICE REMINDERS</span><h3>Remember the moments that matter.</h3><p>Receive a notification on this device on the day of an occasion, at the time you choose. The app must be open for the local reminder checker to run.</p><div className="notification-controls"><label><Clock3 size={14}/> Reminder time<input type="time" value={data?.notificationSettings.time || '09:00'} onChange={event => updateReminderTime(event.target.value)}/></label>{data?.notificationSettings.enabled ? <button className="btn btn-outline" onClick={disableLocalReminders}>Pause reminders</button> : <button className="btn btn-dark" onClick={enableLocalReminders}><Bell size={15}/> Enable on this device</button>}</div><small className="notification-status">{data?.notificationSettings.enabled ? 'Enabled on this browser/device' : 'Not enabled'} · Browser permission: {typeof Notification === 'undefined' ? 'unsupported' : Notification.permission}</small></div></section>
    <section className="remote-push-panel"><div className="remote-push-heading"><div className="notification-settings-icon"><Send size={19}/></div><div><span className="eyebrow-small">CROSS-DEVICE DELIVERY · WEB PUSH</span><h3>Remote notifications</h3><p>Subscribe this browser to a standards-based Web Push service. It works without Firebase, but a trusted sender is still required to deliver notifications from another device.</p></div></div><div className="remote-push-actions">{remotePushSubscribed ? <><span className="push-state"><CheckCircle2 size={15}/> Browser subscription active</span><button className="btn btn-outline" onClick={exportPushSubscription}>Export subscription</button><button className="btn btn-outline" disabled={remotePushBusy} onClick={disableRemotePush}>Unsubscribe</button></> : <button className="btn btn-dark" disabled={remotePushBusy || !getRemotePushConfiguration().vapidPublicKey || !isRemotePushSupported()} onClick={enableRemotePush}>{remotePushBusy ? 'Connecting…' : 'Enable remote push'}</button>}</div><small className="notification-status">{!isRemotePushSupported() ? 'This browser or context does not support Web Push. Use an installed PWA on HTTPS.' : !getRemotePushConfiguration().vapidPublicKey ? 'Not configured: add VITE_WEB_PUSH_VAPID_PUBLIC_KEY to the deployment environment.' : getRemotePushConfiguration().subscriptionEndpoint ? 'VAPID key and subscription API are configured.' : 'VAPID key configured. Subscriptions can be exported for registration with your push sender.'}</small></section>
    <div className="inbox-list">{data?.inbox.map(item => <article className={'inbox-item ' + (item.unread ? 'unread' : '')} key={item.id}><div className="avatar avatar-sage">{item.sender.split(' ').map(x => x[0]).join('').slice(0, 2)}</div><div className="inbox-copy"><div className="row-between"><strong>{item.title}</strong><span>{formatDate(item.date)}</span></div><p>{item.message}</p><div className="row-between"><small>From {item.sender} · {item.kind}</small>{item.unread && <button className="text-button" onClick={() => updateData({ inbox: data!.inbox.map(x => x.id === item.id ? { ...x, unread: false } : x) })}>Mark read</button>}</div></div></article>)}</div>
  </>;
  const renderBusiness = () => <BusinessAppreciation campaigns={data!.campaigns} onChange={items => updateData({ campaigns: items })} notify={notify}/>;
  const renderDesign = () => <CreativeStudio designs={data!.designs} mediaAssets={data!.mediaAssets} onChange={items => updateData({ designs: items })} onMediaChange={items => updateData({ mediaAssets: items })} notify={notify}/>;
  const renderCelebrations = () => <CelebrationEngine celebrations={data!.celebrations} onChange={items => updateData({ celebrations: items })} notify={notify} workspaceName={data!.workspaceName}/>;
  const renderYearbook = () => <YearReview memories={data!.memories} experiences={data!.experiences} occasions={data!.occasions} celebrations={data!.celebrations} journalEntries={data!.journalEntries} people={data!.people} mediaAssets={data!.mediaAssets} notify={notify}/>;
  const renderAdmin = () => <><div className="page-intro"><div><span className="eyebrow-small">YOUR LOCAL WORKSPACE</span><h1>Workspace health</h1><p>Understand what is saved on this device and protect your collection.</p></div><button className="btn btn-dark" onClick={exportWorkspace}><Download size={16}/> Export backup</button></div><div className="stats-grid">{statCard('Total saved records', counts.total, Database, 'sage-bg', 'Across local collections')}{statCard('People', counts.people, Users, 'rose-bg', 'Private relationship records')}{statCard('Experiences', counts.experiences, FileHeart, 'gold-bg', 'Cards and messages')}{statCard('Unread inbox', counts.unread, Inbox, 'blue-bg', 'Items awaiting attention')}</div><div className="settings-card"><div className="settings-row"><div className="settings-icon"><HardDrive size={18}/></div><div><strong>Local database</strong><span>IndexedDB in this browser. Firebase is not configured.</span></div><span className="pill-good">Available</span></div><div className="settings-row"><div className="settings-icon"><CloudOff size={18}/></div><div><strong>Cloud synchronisation</strong><span>Not connected. Your local workspace continues to work.</span></div><span className="pill-soft">Optional</span></div><div className="settings-row"><div className="settings-icon"><ShieldCheck size={18}/></div><div><strong>Privacy posture</strong><span>Records are stored in this browser profile on this device.</span></div><span className="pill-good">Local</span></div></div></>;
  const renderSpace = () => <><div className="page-intro"><div><span className="eyebrow-small">YOUR ACCOUNT, YOUR CHOICES</span><h1>{pageTitles.space}</h1><p>Manage your local workspace, data portability and experience preferences.</p></div></div><div className="space-profile"><div className="avatar avatar-sage profile-avatar">YO</div><div><span className="eyebrow-small">LOCAL PROFILE</span><h2>{data?.workspaceName || 'My Year of Us'}</h2><p>Guest workspace · No account required</p></div><span className="pill-good">Local mode</span></div><div className="settings-card"><div className="settings-heading"><div><h3>Storage & connection</h3><p>Local-first mode is active. No Firebase account or configuration is required.</p></div><span className="pill-good">Local mode</span></div><div className="settings-row"><div className="settings-icon"><Database size={18}/></div><div><strong>Browser database</strong><span>IndexedDB with a localStorage fallback for basic records.</span></div><span className="pill-good">On</span></div><div className="settings-row"><div className="settings-icon"><Cloud size={18}/></div><div><strong>Cloud provider</strong><span>Firebase adapter is not configured in this release.</span></div><span className="pill-soft">Not connected</span></div><div className="settings-row"><div className="settings-icon"><Smartphone size={18}/></div><div><strong>Offline installation</strong><span>Install this PWA to keep the app shell available offline after caching.</span></div><span className="pill-soft">{online ? 'Online now' : 'Offline now'}</span></div><button className="btn btn-outline" onClick={async () => { const result = await requestPersistentStorage(); notify(result ? 'The browser granted persistent storage.' : 'Persistent storage was not granted. Export backups regularly.'); }}><ShieldCheck size={15}/> Request persistent storage</button></div><div className="settings-card"><h3>Your data belongs to you</h3><p>Export your workspace as JSON, or import a previous backup. Keep a separate copy of important photographs and memories.</p><div className="button-row"><button className="btn btn-dark" onClick={exportWorkspace}><LockKeyhole size={15}/> Export encrypted backup</button><button className="btn btn-outline" onClick={exportWorkspacePlain}><Download size={15}/> Export unencrypted JSON</button><button className="btn btn-outline" onClick={() => importRef.current?.click()}><Upload size={15}/> Import / restore</button><input ref={importRef} type="file" accept="application/json,.json,.ayou" hidden onChange={e => importWorkspace(e.target.files?.[0])}/></div></div><DirectTransfer/><div className="settings-card"><h3>About this project</h3><p><strong>A Year of Us</strong> is a personal project in collaboration with <strong>The TechSpace</strong>.</p><p className="muted">Every Moment. Every Person. Every Reason to Be Grateful.</p></div></>;

  const content = () => {
    if (storageError) return <section className="storage-error-panel"><ShieldCheck size={32}/><h1>Your saved space needs attention</h1><p>{storageError}</p><p>Your existing browser data has not been replaced. Retry the read or restore from a backup on a supported browser.</p><button className="btn btn-dark" onClick={() => { setStorageError(''); loadWorkspace().then(saved => setData(saved || createEmptyWorkspace())).catch(error => setStorageError(error instanceof Error ? error.message : 'The local workspace could not be opened.')); }}>Retry local storage</button></section>;
    if (!data) return <div className="loading-state"><div className="loader-orbit"/><p>Preparing your space...</p></div>;
    switch (page) {
      case 'home': return renderHome(); case 'create': return renderCreate();
      case 'appreciation': return renderExperiences('appreciation'); case 'greetings': return renderExperiences('greetings');
      case 'people': return renderPeople(); case 'memories': return renderMemories(); case 'calendar': return renderCalendar();
      case 'circles': return renderCircles(); case 'letters': return renderLetters(); case 'inbox': return renderInbox();
      case 'business': return renderBusiness(); case 'design': return renderDesign(); case 'space': return renderSpace(); case 'admin': return renderAdmin(); case 'celebrations': return renderCelebrations(); case 'yearbook': return renderYearbook();
      default: return renderHome();
    }
  };

  if (!data) return <div className="app-loading"><div className="brand-loading">a year <i>of</i> us</div><div className="loader-orbit"/><p>Making space for what matters.</p></div>;

  return <div className="app-shell">
    <aside className={'sidebar ' + (menuOpen ? 'sidebar-open' : '')}>
      <button className="brand-lockup" onClick={() => setNav('home')}><span>a year <i>of</i> us</span><small>EVERY MOMENT, EVERY PERSON</small></button>
      <div className="side-mode"><span className="status-dot"/><span>PERSONAL WORKSPACE</span></div>
      <nav>{navGroups.map(group => <div className="nav-group" key={group.label}><span className="nav-label">{group.label}</span>{group.items.map(navButton)}</div>)}</nav>
      <div className="sidebar-bottom"><div className="sidebar-note"><Sprout size={17}/><p>Make room for the moments that make life feel full.</p></div><div className="sidebar-user"><div className="avatar avatar-sage">YO</div><div><strong>My workspace</strong><span>{data.demoMode ? 'Sample collection' : 'Personal collection'}</span></div><button className="icon-button" onClick={() => setNav('space')}><Settings size={16}/></button></div></div>
    </aside>
    <div className="main-column">
      <header className="topbar"><div className="topbar-mobile"><button className="icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation"><Menu size={20}/></button><span className="brand-mini">a year <i>of</i> us</span></div><div className="breadcrumb"><span>YOUR WORKSPACE</span><ChevronRight size={13}/><strong>{pageTitles[page]}</strong></div><div className="top-actions"><label className="search-box"><Search size={16}/><input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search your space..."/><kbd>⌘ K</kbd></label><div className="connection-pill"><span className={'status-dot ' + (!online ? 'offline' : '')}/>{online ? 'Local ready' : 'Offline'}</div><button className="icon-button notification-button" onClick={() => setNav('inbox')} aria-label="Open inbox"><Bell size={18}/>{counts.unread > 0 && <b/>}</button><button className="avatar avatar-sage user-avatar" onClick={() => setNav('space')}>YO</button></div></header>
      <main className="page-content"><div className="page-motion" key={page}>{content()}</div><footer className="app-footer"><span>© {new Date().getFullYear()} A Year of Us</span><span>Made with care · In collaboration with The TechSpace</span><button onClick={() => setNav('space')}>Privacy & data <ArrowRight size={12}/></button></footer></main>
    </div>
    <nav className="mobile-nav">{[{ id: 'home' as Page, icon: LayoutDashboard, label: 'Home' }, { id: 'create' as Page, icon: Plus, label: 'Create' }, { id: 'memories' as Page, icon: BookHeart, label: 'Memories' }, { id: 'people' as Page, icon: Users, label: 'People' }, { id: 'space' as Page, icon: CircleUserRound, label: 'My space' }].map(x => { const I = x.icon; return <button key={x.id} className={page === x.id ? 'active' : ''} onClick={() => setNav(x.id)}><I size={19}/><span>{x.label}</span></button>; })}</nav>
    {menuOpen && <button className="mobile-scrim" onClick={() => setMenuOpen(false)} aria-label="Close menu"/>}
    {modal && <div className="modal-backdrop" onMouseDown={e => { if (e.target === e.currentTarget) setModal(null); }}><section className={'modal-card ' + (modal === 'preview' ? 'preview-modal' : '')}>
      <div className="modal-top"><div><span className="eyebrow-small">{modal === 'preview' ? 'A PERSONAL EXPERIENCE' : 'MAKE IT YOURS'}</span><h2>{modal === 'preview' ? 'A closer look' : ({ experience: 'Create an experience', person: 'Add someone important', memory: 'Save a memory', occasion: 'Add an occasion', circle: 'Create a Circle', letter: 'Write a letter', campaign: 'New appreciation campaign' }[modal] || 'Create')}</h2></div><button className="icon-button" onClick={() => setModal(null)} aria-label="Close dialog"><X size={19}/></button></div>
      {modal === 'preview' && active ? <><div className={coverClass(active.theme) + ' preview-cover'}><span className="cover-label">A YEAR OF US · {typeLabel(active.type).toUpperCase()}</span><span className="preview-recipient">FOR {active.recipient.toUpperCase()}</span><h1>{active.title}</h1>{active.photo && <img className="preview-photo" src={active.photo} alt="User added keepsake"/>}<p>{active.message}</p><span className="cover-foot">WITH APPRECIATION</span></div><div className="preview-actions"><button className="btn btn-dark" onClick={() => downloadExperienceImage(active)}><Download size={15}/> Download PNG</button><button className="btn btn-outline" onClick={() => downloadExperience(active)}><FileHeart size={15}/> Download HTML</button><button className="btn btn-outline" onClick={() => shareExperience(active)}><Share2 size={15}/> Share message</button><button className="btn btn-gold" onClick={() => sharePublicExperience(active)}><Link2 size={15}/> Create public link</button><button className="btn btn-outline" onClick={() => { updateData({ experiences: data.experiences.map(e => e.id === active.id ? { ...e, status: 'Published locally' } : e) }); notify('Marked as published in your local collection.'); }}><Check size={15}/> Mark published</button></div><p className="helper-line"><Info size={14}/> The public link contains this experience's text in its URL fragment. Anyone with the link can view it; photos and private workspace data are not included. The link requires this app to be hosted online.</p></> : <form className="modal-form" onSubmit={e => { e.preventDefault(); if (modal === 'experience') saveExperience(); if (modal === 'person') savePerson(); if (modal === 'memory') saveMemory(); if (modal === 'occasion') saveOccasion(); if (modal === 'circle') saveCircle(); if (modal === 'letter') saveLetter(); if (modal === 'campaign') saveCampaign(); }}>
        {modal === 'experience' && <><label>Experience type<select value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}><option value="appreciation">Appreciation</option><option value="christmas">Christmas greeting</option><option value="new-year">New Year greeting</option><option value="birthday">Birthday</option><option value="thank-you">Thank you</option><option value="milestone">Milestone</option><option value="business">Business appreciation</option></select></label><label>Title<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="A note of gratitude"/></label><label>For someone<input value={form.recipient} onChange={e => setForm({ ...form, recipient: e.target.value })} placeholder="Name or group"/></label><label>Your message<textarea required rows={5} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Write in your own words..."/></label><div className="assist-strip"><Sparkles size={15}/><span>Need a starting point?</span><button type="button" onClick={() => setForm({ ...form, message: form.message ? form.message + '\n\n' + 'I appreciate the little things you do and the way you make space for others. Thank you for being part of my story.' : 'I appreciate the little things you do and the way you make space for others. Thank you for being part of my story.' })}>Add a thoughtful prompt</button><small>Local writing prompt · no AI connection</small></div><div className="form-grid"><label>Design mood<select value={form.theme} onChange={e => setForm({ ...form, theme: e.target.value })}>{themesList.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label><label>Occasion date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label></div><div className="upload-choice"><input ref={photoRef} type="file" accept="image/*" hidden onChange={e => uploadPhoto(e.target.files?.[0])}/><button type="button" className="btn btn-outline" onClick={() => photoRef.current?.click()}><ImagePlus size={15}/> Add a photograph</button>{photo && <span className="pill-good"><Check size={12}/> Image ready</span>}</div></>}
        {modal === 'person' && <><label>Full name<input required value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Enter their name"/></label><div className="form-grid"><label>Relationship group<select value={form.group} onChange={e => setForm({ ...form, group: e.target.value })}>{['Family', 'Friends', 'Work', 'Mentors', 'Business', 'Community', 'Other'].map(x => <option key={x}>{x}</option>)}</select></label><label>Relationship<input value={form.role} onChange={e => setForm({ ...form, role: e.target.value })} placeholder="Friend, aunt, mentor..."/></label><label>Birthday (optional)<input type="date" value={form.birthday} onChange={e => setForm({ ...form, birthday: e.target.value })}/></label></div><label>Personal note<textarea rows={3} value={form.note} onChange={e => setForm({ ...form, note: e.target.value })} placeholder="What would you like to remember about them?"/></label></>}
        {modal === 'memory' && <><label>Memory title<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="A moment worth keeping"/></label><div className="form-grid"><label>Date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label><label>Collection<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{['Everyday', 'Family', 'Friendship', 'Milestone', 'Work', 'Travel', 'Reflection'].map(x => <option key={x}>{x}</option>)}</select></label></div><label>Story or caption<textarea rows={4} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="What made this moment worth keeping?"/></label><label>People in this memory<input value={form.person} onChange={e => setForm({ ...form, person: e.target.value })} placeholder="Names, separated by commas"/></label><div className="upload-choice"><input ref={photoRef} type="file" accept="image/*" hidden onChange={e => uploadPhoto(e.target.files?.[0])}/><button type="button" className="btn btn-outline" onClick={() => photoRef.current?.click()}><ImagePlus size={15}/> Add a photograph</button>{photo && <span className="pill-good"><Check size={12}/> Image ready</span>}</div></>}
        {modal === 'occasion' && <><label>Occasion<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Birthday, anniversary, milestone..."/></label><div className="form-grid"><label>Date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label><label>Type<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value })}>{['Birthday', 'Anniversary', 'Milestone', 'Celebration', 'Reminder', 'Other'].map(x => <option key={x}>{x}</option>)}</select></label></div><label>Person or group<input value={form.person} onChange={e => setForm({ ...form, person: e.target.value })} placeholder="Who is this moment for?"/></label></>}
        {modal === 'circle' && <><label>Circle name<input required value={form.circleName} onChange={e => setForm({ ...form, circleName: e.target.value })} placeholder="Our family, the Sunday table..."/></label><label>What is this Circle for?<textarea rows={3} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="A shared place for..."/></label><p className="helper-line"><Info size={14}/> This also creates an offline shared space. Invite links let members join; they exchange contribution files manually because no sync server is connected.</p></>}
        {modal === 'letter' && <><label>Letter title<input required value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="Dear future me..."/></label><label>For<input value={form.recipient} onChange={e => setForm({ ...form, recipient: e.target.value })} placeholder="My future self or a person's name"/></label><label>Letter<textarea required rows={6} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} placeholder="Write something you want to preserve..."/></label><label>Intended date<input type="date" value={form.date} onChange={e => setForm({ ...form, date: e.target.value })}/></label><p className="helper-line"><LockKeyhole size={14}/> Saved privately on this device. It will not send itself while the app is closed.</p></>}
        {modal === 'campaign' && <><label>Campaign name<input required value={form.campaignName} onChange={e => setForm({ ...form, campaignName: e.target.value })} placeholder="Year-end customer appreciation"/></label><label>Audience<select value={form.audience} onChange={e => setForm({ ...form, audience: e.target.value })}>{['Customers', 'Employees', 'Partners', 'Suppliers', 'Community'].map(x => <option key={x}>{x}</option>)}</select></label><label>Design mood<select value={form.theme} onChange={e => setForm({ ...form, theme: e.target.value })}>{themesList.map(t => <option key={t.id} value={t.id}>{t.label}</option>)}</select></label><p className="helper-line"><Info size={14}/> This creates a campaign draft. Recipient import, approvals and delivery automation are cloud-dependent.</p></>}
        <div className="modal-footer"><button type="button" className="btn btn-outline" onClick={() => setModal(null)}>Cancel</button><button type="submit" className="btn btn-dark"><Check size={15}/> Save to my space</button></div>
      </form>}
    </section></div>}
    {toast && <div className="toast-message"><CheckCircle2 size={17}/>{toast}</div>}
  </div>;
}

function EmptyState({ title, text, action, onClick }: { title: string; text: string; action: string; onClick: () => void }) {
  return <div className="empty-state"><div><Sprout size={24}/></div><h3>{title}</h3><p>{text}</p><button className="btn btn-outline" onClick={onClick}>{action} <ArrowRight size={14}/></button></div>;
}

export default App;
