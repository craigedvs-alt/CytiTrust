import { useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  FileText,
  RefreshCw,
  Trash2,
  Upload,
} from 'lucide-react';
import { OnboardingLayout } from './OnboardingLayout';
import { SearchableSelect, type SelectOption } from './SearchableSelect';
import {
  COUNTRIES,
  ID_DOCUMENT_TYPES,
  formatBytes,
} from '../../data/internationalData';
import {
  fetchCustomerDocumentBlobUrl,
  removeIdentityDocument,
  saveIdentityVerification,
  uploadIdentityDocument,
  type UploadedDocMeta,
} from '../../lib/onboardingApi';
import { useOnboarding } from '../../context/OnboardingContext';

interface IdentityVerificationPageProps {
  onNavigate: (path: string) => void;
  onReturnHome: () => void;
}

const COUNTRY_OPTIONS: SelectOption[] = COUNTRIES.map((c) => ({
  value: c.name,
  label: c.name,
  secondary: c.code,
}));

const MAX_BYTES = 5 * 1024 * 1024;
const ACCEPTED_TYPES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'application/pdf']);

function readFileAsBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Could not read the selected file.'));
    reader.readAsDataURL(file);
  });
}

interface UploadCardProps {
  side: 'front' | 'back';
  title: string;
  required?: boolean;
  doc: UploadedDocMeta | null;
  progress: number | null;
  previewUrl: string | null;
  error: string | null;
  onSelectFile: (file: File) => void;
  onRemove: () => void;
}

function DocumentUploadCard({
  side,
  title,
  required,
  doc,
  progress,
  previewUrl,
  error,
  onSelectFile,
  onRemove,
}: UploadCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onSelectFile(file);
  }

  return (
    <div className="border border-[#D0D7DE] rounded-md p-4 bg-[#F4F6F8]/60 space-y-3">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]">
            {title}
            {required && <span className="text-[#DC2626] ml-1">*</span>}
          </p>
          <p className="text-[11px] text-[#667085] mt-0.5">JPG, JPEG, PNG, or PDF (max 5 MB)</p>
        </div>
        {doc && (
          <span className="text-[11px] font-mono text-[#0F766E] font-semibold whitespace-nowrap shrink-0">
            Uploaded
          </span>
        )}
      </div>

      <input
        ref={inputRef}
        id={`kyc-upload-${side}`}
        type="file"
        accept=".jpg,.jpeg,.png,.pdf,image/jpeg,image/png,application/pdf"
        onChange={handleChange}
        className="hidden"
      />

      {progress !== null && (
        <div className="space-y-1">
          <div className="flex justify-between text-[11px] font-mono text-[#2457A7]">
            <span>Uploading document...</span>
            <span>{progress}%</span>
          </div>
          <div className="h-1.5 bg-[#E2E7ED] rounded-full overflow-hidden">
            <div
              className="h-full bg-[#2457A7] transition-all duration-150"
              style={{ width: `${progress}%` }}
            />
          </div>
        </div>
      )}

      {doc ? (
        <div className="bg-white border border-[#E2E7ED] rounded-md p-3 space-y-3">
          {previewUrl && doc.mimeType.startsWith('image/') ? (
            <div className="w-full h-36 rounded overflow-hidden bg-[#F4F6F8] border border-[#E2E7ED]">
              <img
                src={previewUrl}
                alt={`${title} preview`}
                className="w-full h-full object-contain"
              />
            </div>
          ) : (
            <div className="flex items-center gap-2.5 p-3 rounded bg-[#F4F6F8] text-[#102B50]">
              <FileText className="w-5 h-5 shrink-0 text-[#2457A7]" aria-hidden="true" />
              <span className="text-xs font-medium truncate">{doc.originalName}</span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="min-w-0">
              <p className="font-medium text-[#202A35] truncate">{doc.originalName}</p>
              <p className="text-[11px] text-[#667085] font-mono">{formatBytes(doc.sizeBytes)}</p>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#D0D7DE] text-[11px] font-semibold text-[#102B50] hover:bg-[#F4F6F8]"
              >
                <RefreshCw className="w-3 h-3" aria-hidden="true" />
                <span>Replace</span>
              </button>
              <button
                type="button"
                onClick={onRemove}
                aria-label={`Remove ${title}`}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded border border-[#DC2626]/30 text-[11px] font-semibold text-[#DC2626] hover:bg-[#DC2626]/5"
              >
                <Trash2 className="w-3 h-3" aria-hidden="true" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="w-full py-8 px-4 rounded-md border border-dashed border-[#2457A7]/50 bg-white hover:bg-[#2457A7]/5 transition-colors flex flex-col items-center justify-center gap-2 text-center"
        >
          <Upload className="w-5 h-5 text-[#2457A7]" aria-hidden="true" />
          <span className="text-xs font-semibold text-[#102B50]">
            Click to upload {side === 'front' ? 'front' : 'back'} side
          </span>
          <span className="text-[11px] text-[#667085]">Accepted: JPG, JPEG, PNG, PDF · Max 5 MB</span>
        </button>
      )}

      {error && <p className="text-xs text-[#DC2626]">{error}</p>}
    </div>
  );
}

export function IdentityVerificationPage({
  onNavigate,
  onReturnHome,
}: IdentityVerificationPageProps) {
  const { application, setApplication } = useOnboarding();

  const [documentType, setDocumentType] = useState<string>('');
  const [documentNumber, setDocumentNumber] = useState('');
  const [issueDate, setIssueDate] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [issuingCountry, setIssuingCountry] = useState('');
  const [uploadProgress, setUploadProgress] = useState<{ front: number | null; back: number | null }>({
    front: null,
    back: null,
  });
  const [uploadErrors, setUploadErrors] = useState<{ front: string | null; back: string | null }>({
    front: null,
    back: null,
  });
  const [previews, setPreviews] = useState<{ front: string | null; back: string | null }>({
    front: null,
    back: null,
  });
  const [submitting, setSubmitting] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (!application) return;
    if (application.kyc) {
      setDocumentType(application.kyc.documentType || '');
      setDocumentNumber(application.kyc.documentNumber || '');
      setIssueDate(application.kyc.issueDate || '');
      setExpiryDate(application.kyc.expiryDate || '');
      setIssuingCountry(application.kyc.issuingCountry || application.countryOfResidence);
    } else {
      setIssuingCountry(application.countryOfResidence);
    }
  }, [application]);

  const frontDoc = application?.kyc?.frontDoc ?? null;
  const backDoc = application?.kyc?.backDoc ?? null;
  const frontUploadedAt = frontDoc?.uploadedAt ?? null;
  const backUploadedAt = backDoc?.uploadedAt ?? null;
  const frontMimeType = frontDoc?.mimeType ?? '';
  const backMimeType = backDoc?.mimeType ?? '';

  useEffect(() => {
    let active = true;
    const created: string[] = [];

    async function loadPreview(side: 'front' | 'back', mimeType: string) {
      if (!mimeType.startsWith('image/')) {
        setPreviews((prev) => ({ ...prev, [side]: null }));
        return;
      }
      try {
        const url = await fetchCustomerDocumentBlobUrl(side);
        if (active) {
          created.push(url);
          setPreviews((prev) => ({ ...prev, [side]: url }));
        } else {
          URL.revokeObjectURL(url);
        }
      } catch {
        // ignore preview fetch failure
      }
    }

    if (frontUploadedAt !== null) {
      void loadPreview('front', frontMimeType);
    } else {
      setPreviews((prev) => ({ ...prev, front: null }));
    }

    if (backUploadedAt !== null) {
      void loadPreview('back', backMimeType);
    } else {
      setPreviews((prev) => ({ ...prev, back: null }));
    }

    return () => {
      active = false;
      for (const u of created) URL.revokeObjectURL(u);
    };
  }, [frontUploadedAt, frontMimeType, backUploadedAt, backMimeType]);

  const canSubmit = useMemo(() => {
    return Boolean(
      documentType &&
        documentNumber.trim().length >= 3 &&
        issuingCountry &&
        application?.kyc?.frontDoc
    );
  }, [documentType, documentNumber, issuingCountry, application?.kyc?.frontDoc]);

  if (!application) {
    return (
      <OnboardingLayout
        currentStage="identity_verification"
        completedStages={[]}
        title="Identity Verification (KYC)"
        subtitle="Sign in or start your application to upload identification documents."
        onReturnHome={onReturnHome}
      >
        <div className="py-6 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={() => onNavigate('/register')}
            className="px-6 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold hover:bg-[#2457A7]"
          >
            Start Registration
          </button>
          <button
            type="button"
            onClick={() => onNavigate('/dashboard')}
            className="px-6 py-3 rounded-md border border-[#D0D7DE] bg-white text-[#102B50] text-sm font-semibold"
          >
            Customer Sign In
          </button>
        </div>
      </OnboardingLayout>
    );
  }

  async function handleFileSelect(side: 'front' | 'back', file: File) {
    setUploadErrors((prev) => ({ ...prev, [side]: null }));

    const ext = file.name.toLowerCase().split('.').pop() || '';
    const allowedExt = new Set(['jpg', 'jpeg', 'png', 'pdf']);
    if (!allowedExt.has(ext) || (file.type && !ACCEPTED_TYPES.has(file.type.toLowerCase()))) {
      setUploadErrors((prev) => ({
        ...prev,
        [side]: 'Unsupported file format. Please upload JPG, JPEG, PNG, or PDF.',
      }));
      return;
    }
    if (file.size <= 0 || file.size > MAX_BYTES) {
      setUploadErrors((prev) => ({
        ...prev,
        [side]: 'File exceeds the 5 MB maximum upload size.',
      }));
      return;
    }

    const mimeType =
      file.type && ACCEPTED_TYPES.has(file.type.toLowerCase())
        ? file.type.toLowerCase()
        : ext === 'pdf'
          ? 'application/pdf'
          : ext === 'png'
            ? 'image/png'
            : 'image/jpeg';

    try {
      setUploadProgress((prev) => ({ ...prev, [side]: 10 }));
      const base64Data = await readFileAsBase64(file);
      const res = await uploadIdentityDocument(
        {
          side,
          fileName: file.name,
          mimeType,
          base64Data,
        },
        (pct) => setUploadProgress((prev) => ({ ...prev, [side]: pct }))
      );
      setApplication(res.application);
    } catch (err) {
      setUploadErrors((prev) => ({
        ...prev,
        [side]: err instanceof Error ? err.message : 'Upload failed. Please try again.',
      }));
    } finally {
      setTimeout(() => {
        setUploadProgress((prev) => ({ ...prev, [side]: null }));
      }, 400);
    }
  }

  async function handleRemove(side: 'front' | 'back') {
    try {
      const res = await removeIdentityDocument(side);
      setApplication(res.application);
      setPreviews((prev) => ({ ...prev, [side]: null }));
      setUploadErrors((prev) => ({ ...prev, [side]: null }));
    } catch (err) {
      setUploadErrors((prev) => ({
        ...prev,
        [side]: err instanceof Error ? err.message : 'Could not remove file.',
      }));
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (!canSubmit || submitting) return;
    setServerError(null);
    setSubmitting(true);
    try {
      const res = await saveIdentityVerification({
        documentType,
        documentNumber: documentNumber.trim(),
        issueDate,
        expiryDate,
        issuingCountry,
      });
      setApplication(res.application);
      onNavigate(res.nextRoute);
    } catch (err) {
      setServerError(
        err instanceof Error ? err.message : 'Unable to save identity verification details.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <OnboardingLayout
      currentStage="identity_verification"
      completedStages={application.completedStages}
      applicationId={application.appId}
      onReturnHome={onReturnHome}
      onNavigateDashboard={() => onNavigate('/dashboard')}
    >
      <form onSubmit={handleSubmit} noValidate className="space-y-7">
        {serverError && (
          <div
            role="alert"
            className="flex items-start gap-2.5 p-3.5 rounded-md border border-[#DC2626]/30 bg-[#DC2626]/5 text-sm text-[#B91C1C]"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
            <span>{serverError}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-1.5">
            <label
              htmlFor="kyc-doc-type"
              className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
            >
              Document Type <span className="text-[#DC2626]">*</span>
            </label>
            <select
              id="kyc-doc-type"
              value={documentType}
              onChange={(e) => setDocumentType(e.target.value)}
              className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] bg-white text-sm text-[#202A35] focus:outline-none focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15"
            >
              <option value="">Select identification document</option>
              {ID_DOCUMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="kyc-doc-number"
              className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
            >
              Document Number <span className="text-[#DC2626]">*</span>
            </label>
            <input
              id="kyc-doc-number"
              type="text"
              value={documentNumber}
              onChange={(e) => setDocumentNumber(e.target.value)}
              placeholder="Enter document ID number"
              className="w-full h-11 px-3.5 rounded-md border border-[#D0D7DE] font-mono text-sm text-[#202A35] placeholder:font-sans placeholder:text-[#667085] focus:outline-none focus:border-[#2457A7] focus:ring-2 focus:ring-[#2457A7]/15"
            />
          </div>

          <SearchableSelect
            id="kyc-issuing-country"
            label="Issuing Country"
            placeholder="Search issuing country"
            value={issuingCountry}
            options={COUNTRY_OPTIONS}
            onChange={setIssuingCountry}
            required
          />

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="kyc-issue-date"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Issue Date
              </label>
              <input
                id="kyc-issue-date"
                type="date"
                value={issueDate}
                onChange={(e) => setIssueDate(e.target.value)}
                className="w-full h-11 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="kyc-expiry-date"
                className="block text-xs font-semibold uppercase tracking-[0.06em] text-[#102B50]"
              >
                Expiry Date
              </label>
              <input
                id="kyc-expiry-date"
                type="date"
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="w-full h-11 px-3 rounded-md border border-[#D0D7DE] text-sm focus:outline-none focus:border-[#2457A7]"
              />
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <DocumentUploadCard
            side="front"
            title="Document Front Side"
            required
            doc={application.kyc?.frontDoc ?? null}
            progress={uploadProgress.front}
            previewUrl={previews.front}
            error={uploadErrors.front}
            onSelectFile={(file) => void handleFileSelect('front', file)}
            onRemove={() => void handleRemove('front')}
          />
          <DocumentUploadCard
            side="back"
            title="Document Back Side (If Applicable)"
            doc={application.kyc?.backDoc ?? null}
            progress={uploadProgress.back}
            previewUrl={previews.back}
            error={uploadErrors.back}
            onSelectFile={(file) => void handleFileSelect('back', file)}
            onRemove={() => void handleRemove('back')}
          />
        </div>

        <div className="pt-4 border-t border-[#E2E7ED] flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => onNavigate('/personal-information')}
            className="inline-flex items-center gap-2 px-6 py-3 rounded-md border border-[#D0D7DE] bg-white text-sm font-semibold text-[#102B50] hover:bg-[#F4F6F8] transition-colors whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>BACK</span>
          </button>

          <button
            type="submit"
            disabled={!canSubmit || submitting}
            className="inline-flex items-center gap-2 px-8 py-3 rounded-md bg-[#102B50] text-white text-sm font-semibold tracking-wide hover:bg-[#2457A7] disabled:bg-[#98A2B3] disabled:cursor-not-allowed transition-colors whitespace-nowrap shrink-0"
          >
            <span>{submitting ? 'SAVING...' : 'PROCEED'}</span>
            <ArrowRight className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      </form>
    </OnboardingLayout>
  );
}
