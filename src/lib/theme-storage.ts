// Server/client shared constants: keep the head bootstrap script outside a client boundary.
export const THEME_STORAGE_KEY = "theme";

/** 初回描画のちらつきを防ぐため、layout.tsx の <head> で同じ処理を先に走らせる。 */
export const RESTORE_THEME_BEFORE_PAINT = `try{var m=localStorage.getItem("${THEME_STORAGE_KEY}");if(m==="light"||m==="dark"){document.documentElement.dataset.theme=m}}catch{}`;

