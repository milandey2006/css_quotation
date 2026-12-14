'use client';

import { useRef, useState } from 'react';
import { toast } from 'sonner';

// A4 at 200 dpi: sharp in print, small enough to upload.
const MAX_W = 1654;
const MAX_H = 2339;

async function toJpeg(file) {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_W / img.naturalWidth, MAX_H / img.naturalHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff'; // transparent PNGs get a white page, not a black one
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9));
    if (!blob) throw new Error('empty');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });

// Checkbox + image for the full-page advertisement after the Terms & Conditions page.
export default function AdPageOption({ show, image, onChange }) {
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const toggle = async (checked) => {
    onChange('meta', 'showAdPage', checked);
    if (!checked || image) return;
    // Start with the image used last time.
    setBusy(true);
    try {
      const res = await fetch('/api/ad-image');
      const last = res.ok ? (await res.json()).image : null;
      if (last) onChange('meta', 'adImage', last);
    } catch {
      // No last image to offer; they can still choose one.
    } finally {
      setBusy(false);
    }
  };

  const choose = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = ''; // so the same file can be chosen again
    if (!file) return;
    setBusy(true);
    try {
      let jpeg;
      try {
        jpeg = await toJpeg(file);
      } catch {
        toast.error('This file could not be opened. Please choose a JPG or PNG image.');
        return;
      }
      const res = await fetch('/api/ad-image', { method: 'POST', headers: { 'Content-Type': 'image/jpeg' }, body: jpeg });
      if (res.ok) {
        onChange('meta', 'adImage', (await res.json()).image);
      } else if (res.status === 503) {
        // Image storage is not set up (local testing): keep the image inside the quotation itself.
        onChange('meta', 'adImage', await toDataUrl(jpeg));
      } else {
        toast.error((await res.json().catch(() => ({}))).error || 'Could not upload the image.');
      }
    } catch {
      toast.error('Could not upload the image. Please check the internet.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mb-8">
      <h3 className="text-xs font-bold text-blue-500 uppercase tracking-widest mb-4">Advertisement Page</h3>
      <label className="flex items-center gap-2 text-sm cursor-pointer w-fit">
        <input type="checkbox" checked={!!show} onChange={(e) => toggle(e.target.checked)} />
        Add advertisement page after Terms &amp; Conditions
      </label>

      {show && (
        <div className="mt-3 flex items-start gap-4 border border-gray-100 rounded-lg p-4 bg-gray-50/50">
          <div className="w-[84px] h-[119px] shrink-0 bg-white border border-gray-200 rounded flex items-center justify-center overflow-hidden">
            {image ? (
              <img src={image} alt="Advertisement" className="w-full h-full object-contain" />
            ) : (
              <span className="text-[10px] text-gray-500 text-center px-1">{busy ? 'Loading…' : 'No image'}</span>
            )}
          </div>
          <div className="min-w-0">
            <input ref={fileRef} type="file" accept="image/*" onChange={choose} className="hidden" aria-label="Advertisement image" />
            <button
              type="button"
              disabled={busy}
              onClick={() => fileRef.current?.click()}
              className="px-3 py-2 bg-blue-600 text-white text-xs font-semibold rounded hover:bg-blue-700 transition-colors disabled:opacity-60"
            >
              {busy ? 'Please wait…' : image ? 'Change image' : 'Choose image'}
            </button>
            <p className="text-xs text-gray-500 mt-2">
              {image
                ? 'This image fills one whole page. Next time just tick the box and it comes by itself.'
                : 'The page is added once you choose an image.'}
            </p>
            <p className="text-xs text-gray-500 mt-1">Best size: A4 portrait (2480 × 3508).</p>
          </div>
        </div>
      )}
    </div>
  );
}
