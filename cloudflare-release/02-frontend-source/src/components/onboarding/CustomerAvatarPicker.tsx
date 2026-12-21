import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Award,
  Briefcase,
  Camera,
  Check,
  Globe,
  GraduationCap,
  RotateCcw,
  Shield,
  Upload,
  User,
  UserCheck,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';

export type AvatarIconId =
  | 'user'
  | 'user-round'
  | 'user-check'
  | 'briefcase'
  | 'graduation-cap'
  | 'globe'
  | 'shield'
  | 'award';

export type AvatarToneId = 'navy' | 'royal' | 'teal' | 'gold' | 'slate';

interface StoredAvatar {
  mode: 'icon' | 'photo';
  iconId: AvatarIconId;
  toneId: AvatarToneId;
  photoDataUrl?: string;
}

const DEFAULT_AVATAR: StoredAvatar = {
  mode: 'icon',
  iconId: 'user-round',
  toneId: 'navy',
};

const ICON_OPTIONS: Array<{ id: AvatarIconId; label: string; Icon: LucideIcon }> = [
  { id: 'user-round', label: 'Portrait', Icon: UserRound },
  { id: 'user', label: 'Classic', Icon: User },
  { id: 'user-check', label: 'Verified', Icon: UserCheck },
  { id: 'briefcase', label: 'Business', Icon: Briefcase },
  { id: 'graduation-cap', label: 'Student', Icon: GraduationCap },
  { id: 'globe', label: 'Global', Icon: Globe },
  { id: 'shield', label: 'Secure', Icon: Shield },
  { id: 'award', label: 'Premier', Icon: Award },
];

const TONE_OPTIONS: Array<{ id: AvatarToneId; label: string; bg: string; fg: string; ring: string }> = [
  { id: 'navy', label: 'Navy', bg: 'bg-[#102B50]', fg: 'text-white', ring: 'ring-[#102B50]' },
  { id: 'royal', label: 'Royal Blue', bg: 'bg-[#2457A7]', fg: 'text-white', ring: 'ring-[#2457A7]' },
  { id: 'teal', label: 'Teal', bg: 'bg-[#0F766E]', fg: 'text-white', ring: 'ring-[#0F766E]' },
  { id: 'gold', label: 'Gold', bg: 'bg-[#C5A46D]', fg: 'text-[#102B50]', ring: 'ring-[#C5A46D]' },
  { id: 'slate', label: 'Slate', bg: 'bg-[#334155]', fg: 'text-white', ring: 'ring-[#334155]' },
];

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_FILE_BYTES = 5 * 1024 * 1024; // 5 MB before client-side resize

function getStorageKey(profileKey: string): string {
  return `ctb_customer_avatar:${profileKey || 'guest'}`;
}

function readStoredAvatar(profileKey: string): StoredAvatar {
  if (typeof window === 'undefined') return DEFAULT_AVATAR;
  try {
    const raw = window.localStorage.getItem(getStorageKey(profileKey));
    if (!raw) return DEFAULT_AVATAR;
    const parsed = JSON.parse(raw) as Partial<StoredAvatar>;
    const iconValid = ICON_OPTIONS.some((item) => item.id === parsed.iconId);
    const toneValid = TONE_OPTIONS.some((item) => item.id === parsed.toneId);
    const photoValid =
      parsed.mode === 'photo' &&
      typeof parsed.photoDataUrl === 'string' &&
      parsed.photoDataUrl.startsWith('data:image/');
    return {
      mode: photoValid ? 'photo' : 'icon',
      iconId: iconValid && parsed.iconId ? parsed.iconId : DEFAULT_AVATAR.iconId,
      toneId: toneValid && parsed.toneId ? parsed.toneId : DEFAULT_AVATAR.toneId,
      photoDataUrl: photoValid ? parsed.photoDataUrl : undefined,
    };
  } catch {
    return DEFAULT_AVATAR;
  }
}

function writeStoredAvatar(profileKey: string, avatar: StoredAvatar): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(getStorageKey(profileKey), JSON.stringify(avatar));
  } catch {
    // Ignore storage quota errors gracefully
  }
}

function resizeToPassportDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        // Passport aspect ratio 4:5 (240 x 300)
        const targetW = 240;
        const targetH = 300;
        const targetRatio = targetW / targetH;
        const srcRatio = img.width / img.height;

        let cropW = img.width;
        let cropH = img.height;
        let cropX = 0;
        let cropY = 0;

        if (srcRatio > targetRatio) {
          cropW = img.height * targetRatio;
          cropX = (img.width - cropW) / 2;
        } else {
          cropH = img.width / targetRatio;
          cropY = (img.height - cropH) / 2;
        }

        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Unable to process image in this browser.'));
          return;
        }
        ctx.drawImage(img, cropX, cropY, cropW, cropH, 0, 0, targetW, targetH);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      } catch (err) {
        reject(err instanceof Error ? err : new Error('Unable to process image.'));
      } finally {
        URL.revokeObjectURL(objectUrl);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('Could not read the selected image file.'));
    };
    img.src = objectUrl;
  });
}

interface CustomerAvatarPickerProps {
  profileKey: string;
  customerName?: string;
}

export function CustomerAvatarPicker({
  profileKey,
  customerName,
}: CustomerAvatarPickerProps) {
  const [avatar, setAvatar] = useState<StoredAvatar>(() => readStoredAvatar(profileKey));
  const [open, setOpen] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    setAvatar(readStoredAvatar(profileKey));
  }, [profileKey]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  function commitAvatar(next: StoredAvatar) {
    setAvatar(next);
    writeStoredAvatar(profileKey, next);
  }

  async function handleFileChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;

    setUploadError(null);
    if (!ALLOWED_TYPES.has(file.type)) {
      setUploadError('Please upload a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setUploadError('Image must be 5 MB or smaller.');
      return;
    }

    setUploading(true);
    try {
      const dataUrl = await resizeToPassportDataUrl(file);
      commitAvatar({ ...avatar, mode: 'photo', photoDataUrl: dataUrl });
    } catch (err) {
      setUploadError(err instanceof Error ? err.message : 'Unable to upload image.');
    } finally {
      setUploading(false);
    }
  }

  const activeIcon =
    ICON_OPTIONS.find((item) => item.id === avatar.iconId) ?? ICON_OPTIONS[0];
  const activeTone =
    TONE_OPTIONS.find((item) => item.id === avatar.toneId) ?? TONE_OPTIONS[0];
  const ActiveIcon = activeIcon.Icon;

  return (
    <>
      <button
        type="button"
        onClick={() => {
          setUploadError(null);
          setOpen(true);
        }}
        title="Change profile photo or icon"
        aria-label="Edit customer profile photo or icon"
        className="group relative flex items-center justify-center w-9 h-11 rounded-md border border-[#C5A46D]/60 shadow-sm overflow-visible shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#2457A7]"
      >
        <span
          className={`w-full h-full rounded-[5px] overflow-hidden flex items-center justify-center transition-opacity group-hover:opacity-90 ${activeTone.bg} ${activeTone.fg}`}
        >
          {avatar.mode === 'photo' && avatar.photoDataUrl ? (
            <img
              src={avatar.photoDataUrl}
              alt={customerName ? `${customerName} profile portrait` : 'Customer profile portrait'}
              className="w-full h-full object-cover object-top"
            />
          ) : (
            <ActiveIcon className="w-5 h-5" aria-hidden="true" />
          )}
        </span>
        <span
          aria-hidden="true"
          className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-white border border-[#D0D7DE] text-[#102B50] flex items-center justify-center shadow-xs group-hover:bg-[#102B50] group-hover:text-white group-hover:border-[#102B50] transition-colors"
        >
          <Camera className="w-2.5 h-2.5" />
        </span>
      </button>

      {open && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="avatar-picker-title"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#102B50]/50 backdrop-blur-[2px]"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white border border-[#E2E7ED] rounded-lg shadow-xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-4 bg-[#102B50] text-white border-b-[3px] border-[#C5A46D] flex items-center justify-between gap-3">
              <div>
                <h2 id="avatar-picker-title" className="text-sm font-semibold">
                  Customer Profile Picture &amp; Icon
                </h2>
                <p className="text-[11px] text-slate-300 mt-0.5">
                  Upload a passport photo or select an avatar icon.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close avatar picker"
                className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10 transition-colors"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-5 space-y-5">
              {/* Live Passport Preview & Upload */}
              <div className="flex items-center gap-4">
                <div
                  className={`w-20 h-24 rounded-md border-2 border-[#C5A46D]/60 overflow-hidden flex items-center justify-center shrink-0 shadow-sm ${activeTone.bg} ${activeTone.fg}`}
                >
                  {avatar.mode === 'photo' && avatar.photoDataUrl ? (
                    <img
                      src={avatar.photoDataUrl}
                      alt="Profile preview"
                      className="w-full h-full object-cover object-top"
                    />
                  ) : (
                    <ActiveIcon className="w-10 h-10" aria-hidden="true" />
                  )}
                </div>

                <div className="flex-1 space-y-2.5 min-w-0">
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(e) => void handleFileChange(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="w-full inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-md bg-[#102B50] text-white text-xs font-semibold hover:bg-[#2457A7] disabled:opacity-60 transition-colors"
                  >
                    <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>{uploading ? 'Processing photo...' : 'Upload Passport Photo'}</span>
                  </button>
                  <p className="text-[11px] text-[#667085] leading-snug">
                    JPG, PNG, or WebP up to 5 MB. Automatically cropped to passport ratio.
                  </p>
                  {uploadError && (
                    <p role="alert" className="text-[11px] font-medium text-[#B91C1C]">
                      {uploadError}
                    </p>
                  )}
                </div>
              </div>

              {/* Icon Picker */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#102B50]">
                  Icon Options
                </p>
                <div className="grid grid-cols-4 gap-2">
                  {ICON_OPTIONS.map(({ id, label, Icon }) => {
                    const selected = avatar.mode === 'icon' && avatar.iconId === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => commitAvatar({ ...avatar, mode: 'icon', iconId: id })}
                        className={`flex flex-col items-center gap-1 py-2.5 px-2 rounded-md border text-[11px] font-medium transition-colors ${
                          selected
                            ? 'bg-[#102B50] border-[#102B50] text-white'
                            : 'bg-[#F4F6F8] border-[#E2E7ED] text-[#202A35] hover:border-[#2457A7]/60'
                        }`}
                      >
                        <Icon className="w-4 h-4" aria-hidden="true" />
                        <span>{label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Icon Colour Swatches */}
              <div className="space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#102B50]">
                  Icon Colour
                </p>
                <div className="flex items-center gap-2.5">
                  {TONE_OPTIONS.map((tone) => {
                    const selected = avatar.toneId === tone.id;
                    return (
                      <button
                        key={tone.id}
                        type="button"
                        aria-label={`Use ${tone.label} colour`}
                        onClick={() =>
                          commitAvatar({
                            ...avatar,
                            mode: 'icon',
                            toneId: tone.id,
                          })
                        }
                        className={`w-8 h-8 rounded-full flex items-center justify-center transition-transform ${tone.bg} ${tone.fg} ${
                          selected ? `ring-2 ring-offset-2 ${tone.ring} scale-105` : 'hover:scale-105'
                        }`}
                      >
                        {selected && <Check className="w-3.5 h-3.5" aria-hidden="true" />}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="pt-3 border-t border-[#E2E7ED] flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setUploadError(null);
                    commitAvatar(DEFAULT_AVATAR);
                  }}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-[#667085] hover:text-[#102B50]"
                >
                  <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Reset Default</span>
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="px-4 py-2 rounded-md bg-[#102B50] text-white text-xs font-semibold hover:bg-[#2457A7] transition-colors"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
