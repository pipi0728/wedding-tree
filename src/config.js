export const IS_MOBILE =
  typeof window !== 'undefined' &&
  (/Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth < 768);

export const THEMES = {
  champagne: {
    name: '黑金香槟',
    bgHex: 0x05070d,
    primaryColor: 0xf7d488,
    secondaryColor: 0xfff3d6,
    accentColor: 0xd99b52,
    trailColor: 0xffdf9a,
    starColor: 0xffe8a3,
    frameBorder: '#d9b574',
  },
  aurora: {
    name: '浪漫粉银',
    bgHex: 0x090710,
    primaryColor: 0xf6b8d0,
    secondaryColor: 0xfff0f6,
    accentColor: 0xb7d4ff,
    trailColor: 0xffcce0,
    starColor: 0xffe6f2,
    frameBorder: '#eab4c8',
  },
  classic: {
    name: '经典红金',
    bgHex: 0x060908,
    primaryColor: 0x2ec47c,
    secondaryColor: 0xf7d07a,
    accentColor: 0xe64848,
    trailColor: 0xffd77d,
    starColor: 0xffe082,
    frameBorder: '#d4af37',
  },
};

// Automatically bundle any photos placed in src/my-photos/
const bundledPhotos = import.meta.glob('./my-photos/*.{jpg,jpeg,png,webp,JPG,JPEG,PNG,WEBP}', {
  eager: true,
  import: 'default',
});

const customEntries = Object.entries(bundledPhotos)
  .sort(([a], [b]) => a.localeCompare(b))
  .slice(0, 24)
  .map(([filePath, url], idx) => {
    const rawName = filePath.split('/').pop()?.replace(/\.[^/.]+$/, '') || `Moment #${idx + 1}`;
    const cleanName = rawName.replace(/[_-]+/g, ' ');
    return {
      url,
      caption: cleanName.length > 24 ? `Moment #${idx + 1}` : cleanName,
    };
  });

const fallbackSamples = [
  { url: 'photos/sample_wedding_1.jpg', caption: 'Golden Hour · Forever' },
  { url: 'photos/sample_wedding_2.jpg', caption: 'Twilight Veil · Us' },
  { url: 'photos/sample_wedding_3.jpg', caption: 'Vows & Rings' },
  { url: 'photos/sample_wedding_4.jpg', caption: 'Timeless Portrait' },
];

const baseList = customEntries.length > 0 ? customEntries : fallbackSamples;
const paddedPhotos = [...baseList];
while (paddedPhotos.length < 10) {
  paddedPhotos.push(...baseList.slice(0, 10 - paddedPhotos.length));
}

export const DEFAULT_PHOTOS = paddedPhotos;

export const SCENE_CONFIG = {
  treeHeight: 15.5,
  treeRadius: 5.6,
  particleCount: IS_MOBILE ? 9500 : 22000,
  trailParticleCount: IS_MOBILE ? 2400 : 4200,
  ambientStarCount: IS_MOBILE ? 750 : 1800,
  bloomStrength: IS_MOBILE ? 0.62 : 0.72,
  bloomRadius: 0.55,
  bloomThreshold: 0.82,
};
