import React, { useState } from 'react';
import {
  Sparkles,
  Heart,
  Star,
  Layers,
  Image as ImageIcon,
  PartyPopper,
  EyeOff,
  Mic,
  X,
  Send,
  Lock,
  Globe,
  Users,
  Check,
  AlertCircle,
} from 'lucide-react';
import type {
  SendWishPayload,
  WishRelationship,
  WishTemplateStyle,
  WishVisibility,
} from '../../types/wishesInMotion';
import { formatSlideStyleLabel } from '../../lib/countdowns/wishesScheduler';

interface SendAWishModalProps {
  eventId: string;
  defaultAuthorName?: string;
  defaultRecipientName?: string;
  defaultRelationship?: WishRelationship;
  defaultRecipientId?: string;
  onClose: () => void;
  onSubmit: (payload: SendWishPayload) => Promise<void>;
  onToast?: (message: string) => void;
}

const TEMPLATE_PREVIEWS: Array<{
  id: WishTemplateStyle;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string; style?: React.CSSProperties }>;
  accentColor: string;
}> = [
  {
    id: 'golden-wish',
    label: 'Golden Wish',
    description: 'Brushed gold radiance with shimmering borders',
    icon: Sparkles,
    accentColor: '#d4af37',
  },
  {
    id: 'love-letter',
    label: 'Love Letter',
    description: 'Warm parchment with delicate crimson seal',
    icon: Heart,
    accentColor: '#e05368',
  },
  {
    id: 'star-message',
    label: 'Star Message',
    description: 'Deep cosmic indigo with sparkling constellations',
    icon: Star,
    accentColor: '#60a5fa',
  },
  {
    id: 'modern-glass',
    label: 'Modern Glass',
    description: 'Frosted glassmorphism with iridescent edges',
    icon: Layers,
    accentColor: '#2dd4bf',
  },
  {
    id: 'memory-message',
    label: 'Memory Keepsake',
    description: 'Polaroid vignette with optional photo & caption',
    icon: ImageIcon,
    accentColor: '#fb923c',
  },
  {
    id: 'celebration-message',
    label: 'Celebration Glow',
    description: 'Champagne bursts and festive sparkles',
    icon: PartyPopper,
    accentColor: '#34d399',
  },
  {
    id: 'anonymous-wish',
    label: 'Anonymous Wish',
    description: 'Mysterious smoked obsidian with ember glow',
    icon: EyeOff,
    accentColor: '#a78bfa',
  },
  {
    id: 'voice-greeting',
    label: 'Voice Greeting',
    description: 'Harmonic sound theme and voice note card',
    icon: Mic,
    accentColor: '#f472b6',
  },
];

const RELATIONSHIPS: WishRelationship[] = [
  'Partner',
  'Family',
  'Close Friend',
  'Friend',
  'Colleague',
  'Community',
];

export const SendAWishModal: React.FC<SendAWishModalProps> = ({
  eventId,
  defaultAuthorName = '',
  defaultRecipientName = '',
  defaultRelationship = 'Community',
  defaultRecipientId,
  onClose,
  onSubmit,
  onToast,
}) => {
  const [authorName, setAuthorName] = useState(defaultAuthorName);
  const [isAnonymous, setIsAnonymous] = useState(false);
  const [message, setMessage] = useState('');
  const [templateStyle, setTemplateStyle] = useState<WishTemplateStyle>('golden-wish');
  const [targetType, setTargetType] = useState<'community' | 'personal'>('community');
  const [recipientName, setRecipientName] = useState(defaultRecipientName);
  const [relationship, setRelationship] = useState<WishRelationship>(defaultRelationship);
  const [visibility, setVisibility] = useState<WishVisibility>('public-community');
  const [photoUrl, setPhotoUrl] = useState('');
  const [photoCaption, setPhotoCaption] = useState('');
  const [voiceUrl, setVoiceUrl] = useState('');
  const [previewOpen, setPreviewOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const charCount = message.length;
  const maxChars = 500;

  const handlePhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      setError('Please select an image smaller than 2MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      const result = ev.target?.result;
      if (typeof result === 'string') {
        setPhotoUrl(result);
        if (templateStyle !== 'memory-message') {
          setTemplateStyle('memory-message');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVoiceUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 3 * 1024 * 1024) {
      setError('Please select an audio file smaller than 3MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = ev => {
      const result = ev.target?.result;
      if (typeof result === 'string') {
        setVoiceUrl(result);
        if (templateStyle !== 'voice-greeting') {
          setTemplateStyle('voice-greeting');
        }
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    const cleanMsg = message.trim();
    if (cleanMsg.length < 3) {
      setError('Please enter a wish message of at least 3 characters.');
      return;
    }
    if (cleanMsg.length > maxChars) {
      setError(`Your wish exceeds the ${maxChars} character limit.`);
      return;
    }

    if (!isAnonymous && !authorName.trim()) {
      setError('Please enter your name, or toggle Anonymous Wish.');
      return;
    }

    if (targetType === 'personal' && !recipientName.trim()) {
      setError('Please enter who this personal greeting is for.');
      return;
    }

    setBusy(true);
    try {
      const payload: SendWishPayload = {
        eventId,
        authorName: isAnonymous ? 'A Well-Wisher' : authorName.trim(),
        isAnonymous,
        message: cleanMsg,
        templateStyle,
        visibility,
        relationship: targetType === 'personal' ? relationship : 'Community',
        recipientId: defaultRecipientId,
        recipientName: targetType === 'personal' ? recipientName.trim() : undefined,
        photoUrl: photoUrl || undefined,
        photoCaption: photoCaption.trim() || undefined,
        voiceUrl: voiceUrl || undefined,
        voiceDurationSec: voiceUrl ? 15 : undefined,
      };

      await onSubmit(payload);
      onToast?.('Your New Year wish was delivered to the celebration ✨');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not deliver your wish. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-md overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-wish-title"
    >
      <div className="relative w-full max-w-2xl rounded-3xl border border-amber-500/30 bg-[#0d121c] p-6 text-white shadow-2xl my-8">
        {/* Header */}
        <div className="flex items-center justify-between pb-4 border-b border-white/10">
          <div className="flex items-center gap-2.5">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-amber-400 to-amber-600 text-black shadow-md">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <h2 id="send-wish-title" className="text-xl font-bold tracking-tight text-amber-200">
                Send a 2027 Celebration Wish
              </h2>
              <p className="text-xs text-white/60">
                Share meaningful words, love, or goodwill into the Grand Midnight Experience
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-full p-2 text-white/50 hover:bg-white/10 hover:text-white transition-colors"
            aria-label="Close"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {error && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-red-500/40 bg-red-950/60 p-3 text-xs text-red-200">
            <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-5 space-y-5">
          {/* SENDER IDENTITY */}
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <label htmlFor="wish-author-name" className="text-xs font-semibold text-white/80">
                Sender Identity
              </label>
              <label className="flex items-center gap-2 text-xs text-amber-300 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isAnonymous}
                  onChange={e => {
                    const checked = e.target.checked;
                    setIsAnonymous(checked);
                    if (checked && templateStyle === 'golden-wish') {
                      setTemplateStyle('anonymous-wish');
                    }
                  }}
                  className="rounded border-white/30 bg-black/40 text-amber-500 focus:ring-0"
                />
                <span>Send Anonymously</span>
              </label>
            </div>

            {!isAnonymous ? (
              <input
                id="wish-author-name"
                type="text"
                value={authorName}
                onChange={e => setAuthorName(e.target.value)}
                placeholder="Your name or nickname"
                maxLength={60}
                className="w-full rounded-xl border border-white/15 bg-black/40 px-3.5 py-2.5 text-sm text-white placeholder-white/40 focus:border-amber-400 focus:outline-none"
              />
            ) : (
              <div className="flex items-center gap-2 rounded-xl bg-purple-950/40 border border-purple-500/20 px-3 py-2 text-xs text-purple-200">
                <EyeOff className="h-4 w-4 text-purple-400 shrink-0" />
                <span>Your identity will appear as <strong>A Well-Wisher</strong>.</span>
              </div>
            )}
          </div>

          {/* TARGET RECIPIENT */}
          <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-white/80">Recipient & Scope</span>
              <div className="flex rounded-lg bg-black/40 p-0.5 text-xs border border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setTargetType('community');
                    setVisibility('public-community');
                  }}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    targetType === 'community'
                      ? 'bg-amber-500 text-black font-semibold'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Globe className="h-3 w-3" /> Community
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setTargetType('personal');
                    setVisibility('private');
                  }}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    targetType === 'personal'
                      ? 'bg-amber-500 text-black font-semibold'
                      : 'text-white/70 hover:text-white'
                  }`}
                >
                  <span className="flex items-center gap-1.5">
                    <Heart className="h-3 w-3" /> Personal
                  </span>
                </button>
              </div>
            </div>

            {targetType === 'personal' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                <div>
                  <label htmlFor="wish-recipient-name" className="block text-[11px] text-white/60 mb-1">
                    Recipient Name
                  </label>
                  <input
                    id="wish-recipient-name"
                    type="text"
                    value={recipientName}
                    onChange={e => setRecipientName(e.target.value)}
                    placeholder="E.g., Maya, Alex, Mom & Dad"
                    maxLength={60}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white placeholder-white/40 focus:border-amber-400 focus:outline-none"
                  />
                </div>
                <div>
                  <label htmlFor="wish-relationship" className="block text-[11px] text-white/60 mb-1">
                    Relationship
                  </label>
                  <select
                    id="wish-relationship"
                    value={relationship}
                    onChange={e => setRelationship(e.target.value as WishRelationship)}
                    className="w-full rounded-xl border border-white/15 bg-black/40 px-3 py-2 text-xs text-white focus:border-amber-400 focus:outline-none"
                  >
                    {RELATIONSHIPS.map(rel => (
                      <option key={rel} value={rel} className="bg-slate-900 text-white">
                        {rel}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            )}

            {/* VISIBILITY SELECTOR */}
            <div className="flex items-center justify-between pt-2 border-t border-white/10 text-xs">
              <span className="text-[11px] text-white/60">Privacy Control:</span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setVisibility('public-community')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border transition-colors ${
                    visibility === 'public-community'
                      ? 'border-emerald-500 bg-emerald-950/40 text-emerald-300'
                      : 'border-white/10 text-white/60 hover:text-white'
                  }`}
                >
                  <Globe className="h-3 w-3" /> Public
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('unlisted')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border transition-colors ${
                    visibility === 'unlisted'
                      ? 'border-cyan-500 bg-cyan-950/40 text-cyan-300'
                      : 'border-white/10 text-white/60 hover:text-white'
                  }`}
                >
                  <Users className="h-3 w-3" /> Circle
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={`flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] border transition-colors ${
                    visibility === 'private'
                      ? 'border-amber-500 bg-amber-950/40 text-amber-300'
                      : 'border-white/10 text-white/60 hover:text-white'
                  }`}
                >
                  <Lock className="h-3 w-3" /> Private
                </button>
              </div>
            </div>
          </div>

          {/* MESSAGE CONTENT */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label htmlFor="wish-message-text" className="text-xs font-semibold text-white/80">
                Your 2027 Wish Message
              </label>
              <span
                className={`text-[11px] ${
                  charCount > 480 ? 'text-red-400 font-bold' : charCount > 400 ? 'text-amber-400' : 'text-white/40'
                }`}
              >
                {charCount}/{maxChars}
              </span>
            </div>
            <textarea
              id="wish-message-text"
              rows={4}
              value={message}
              onChange={e => setMessage(e.target.value)}
              placeholder="May 2027 greet you with quiet wonder, lasting health, and mornings that feel light and full of promise..."
              maxLength={maxChars}
              className="w-full rounded-2xl border border-white/15 bg-black/40 p-3.5 text-sm text-white placeholder-white/35 focus:border-amber-400 focus:outline-none resize-none"
            />
          </div>

          {/* 8 TEMPLATE STYLES PICKER */}
          <div>
            <div className="flex items-center justify-between mb-2">
              <label className="text-xs font-semibold text-white/80">
                Cinematic Template Style
              </label>
              <span className="text-xs text-amber-400 font-medium">
                {formatSlideStyleLabel(templateStyle)}
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {TEMPLATE_PREVIEWS.map(tpl => {
                const Icon = tpl.icon;
                const isSelected = templateStyle === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    type="button"
                    onClick={() => setTemplateStyle(tpl.id)}
                    className={`flex flex-col items-start p-2.5 rounded-xl border text-left transition-all ${
                      isSelected
                        ? 'border-amber-400 bg-amber-500/15 ring-1 ring-amber-400 shadow-md'
                        : 'border-white/10 bg-white/5 hover:border-white/20 hover:bg-white/10'
                    }`}
                  >
                    <div className="flex items-center justify-between w-full mb-1">
                      <Icon className="h-4 w-4" style={{ color: tpl.accentColor }} />
                      {isSelected && <Check className="h-3.5 w-3.5 text-amber-400" />}
                    </div>
                    <span className="text-xs font-semibold text-white">{tpl.label}</span>
                    <span className="text-[10px] text-white/50 line-clamp-1 mt-0.5">
                      {tpl.description}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* OPTIONAL ATTACHMENTS (Photo / Voice) */}
          <div className="rounded-2xl border border-white/10 bg-white/5 p-3.5 space-y-3">
            <span className="text-xs font-semibold text-white/80 block">
              Optional Keepsake Media
            </span>
            <div className="flex flex-wrap gap-3 items-center text-xs">
              {/* Photo attachment */}
              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-black/40 text-white/80 hover:text-white cursor-pointer transition-colors">
                <ImageIcon className="h-3.5 w-3.5 text-amber-400" />
                <span>{photoUrl ? 'Change Photo' : 'Attach Photo'}</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={handlePhotoUpload}
                  className="hidden"
                />
              </label>

              {/* Voice greeting */}
              <label className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-white/15 bg-black/40 text-white/80 hover:text-white cursor-pointer transition-colors">
                <Mic className="h-3.5 w-3.5 text-pink-400" />
                <span>{voiceUrl ? 'Change Audio Note' : 'Attach Voice Note'}</span>
                <input
                  type="file"
                  accept="audio/*"
                  onChange={handleVoiceUpload}
                  className="hidden"
                />
              </label>

              {photoUrl && (
                <button
                  type="button"
                  onClick={() => {
                    setPhotoUrl('');
                    setPhotoCaption('');
                  }}
                  className="text-xs text-red-400 hover:underline"
                >
                  Remove Photo
                </button>
              )}
              {voiceUrl && (
                <button
                  type="button"
                  onClick={() => setVoiceUrl('')}
                  className="text-xs text-red-400 hover:underline"
                >
                  Remove Audio
                </button>
              )}
            </div>

            {photoUrl && (
              <div className="flex items-center gap-3 pt-2 border-t border-white/10">
                <img
                  src={photoUrl}
                  alt="Attachment preview"
                  className="h-12 w-12 rounded-lg object-cover border border-amber-500/40"
                />
                <input
                  type="text"
                  value={photoCaption}
                  onChange={e => setPhotoCaption(e.target.value)}
                  placeholder="Optional photo caption or memory date..."
                  maxLength={120}
                  className="flex-1 rounded-xl border border-white/15 bg-black/40 px-3 py-1.5 text-xs text-white placeholder-white/40 focus:border-amber-400 focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* LIVE PREVIEW TOGGLE */}
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => setPreviewOpen(!previewOpen)}
              className="text-xs text-amber-400 hover:text-amber-300 underline"
            >
              {previewOpen ? 'Hide Preview' : 'Show Live Card Preview'}
            </button>
          </div>

          {/* PREVIEW CARD */}
          {previewOpen && (
            <div className="rounded-2xl border border-amber-500/30 bg-gradient-to-br from-[#121926] to-[#070b12] p-5 shadow-xl transition-all">
              <div className="flex items-center justify-between text-[11px] text-amber-300/80 mb-2">
                <span>{formatSlideStyleLabel(templateStyle)}</span>
                <span>{isAnonymous ? 'Anonymous' : authorName || 'Your Name'}</span>
              </div>
              <p className="text-sm italic text-amber-100 font-serif leading-relaxed">
                "{message.trim() || 'Your message will appear here in motion...'}"
              </p>
              {targetType === 'personal' && recipientName && (
                <div className="mt-3 text-[11px] text-white/50 border-t border-white/10 pt-2">
                  For {recipientName} · {relationship}
                </div>
              )}
            </div>
          )}

          {/* ACTIONS */}
          <div className="flex items-center justify-end gap-3 pt-3 border-t border-white/10">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 text-sm text-white/70 hover:text-white transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !message.trim()}
              className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-amber-600 px-6 py-2.5 text-sm font-semibold text-black shadow-lg transition-transform hover:scale-[1.02] active:scale-[0.98] disabled:opacity-50 disabled:pointer-events-none"
            >
              <Send className="h-4 w-4" />
              <span>{busy ? 'Delivering...' : 'Send into Celebration'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
