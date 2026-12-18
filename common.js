import { esc } from './game.js';

export const $ = (s, r = document) => r.querySelector(s);

export function compressImage(file, max = 480, quality = 0.78) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k);
      c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No se pudo leer la imagen')); };
    img.src = url;
  });
}

// Foto de cualquier proporción: se ve completa y el sobrante se rellena con la misma foto desenfocada
export function photoBox(src, style = '', label = 'Foto del personaje') {
  if (!src) return `<div class="photo empty" style="${style}">${esc(label)}</div>`;
  return `<div class="photo" style="${style}"><img class="bg" src="${src}" alt=""><img class="fg" src="${src}" alt="${esc(label)}"></div>`;
}

// Avatar: inicial o, si ya salió como regalado, la foto del personaje que le tocó
export function avatar(name, photo, size = 36, isNew = false) {
  const st = `width:${size}px;height:${size}px;font-size:${Math.round(size * 0.5)}px`;
  if (photo) return `<span class="av${isNew ? ' new' : ''}" style="${st}"><img src="${photo}" alt=""></span>`;
  return `<span class="av" style="${st}">${esc((name || '?').trim().charAt(0).toUpperCase())}</span>`;
}

export const OPT_CLASS = (i) => 'o' + (i % 4);

export function confettiHtml(n = 30) {
  const colors = ['#C62828', '#FFC943', '#1E5AA8', '#FFFBF0', '#1F6B3A'];
  let h = '<div class="cf" aria-hidden="true">';
  for (let i = 0; i < n; i++) {
    h += `<i style="left:${((i * 37 + 5) % 96) + 2}%;width:${7 + (i % 3) * 3}px;height:${11 + (i % 4) * 4}px;background:${colors[i % 5]};animation-delay:${(1.6 + (i % 7) * 0.12).toFixed(2)}s;animation-duration:${(2.4 + (i % 4) * 0.35).toFixed(2)}s"></i>`;
  }
  return h + '</div>';
}

export function fmt(n) { return String(Math.round(n)); }
