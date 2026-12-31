import { useId } from 'react';

/*
 * The spice pictures: a pepper that ripens from green to red, then a flame. Inline drawings, so they look the same on
 * every phone. The art is from Google's Noto Emoji (U+1F336 and U+1F525), Apache License 2.0, full text in
 * public/licenses.txt. Changed: the pepper is recolored for each level. The flame is unchanged.
 */
const SKIN: Record<number, { shade: string; body: string; shine: string; stem: string }> = {
  1: { shade: '#4f8a1c', body: '#7cbf2e', shine: '#d6f0a0', stem: '#3f6f1d' },
  2: { shade: '#c98a00', body: '#f7b916', shine: '#fff0b0', stem: '#98B71E' },
  3: { shade: '#c94a00', body: '#ff8412', shine: '#ffdca0', stem: '#98B71E' },
  4: { shade: '#b80a20', body: '#f0301c', shine: '#ffc0a0', stem: '#98B71E' },
};

/** `level` is 1-5. Sized by the text around it. Decorative: the control around it carries the label. */
export function Pepper({ level }: { level: number }) {
  const skin = SKIN[level];
  return (
    <svg className={'pepper heat-' + level} viewBox="0 0 128 128" aria-hidden focusable="false">
      {skin ? (
        <>
          <path fill={skin.shade} d="M113.69,45.18l-11.26,4.32L80.09,98.67l-36.13,24.59c0,0,24.87,2.06,44.2-11.07 s29.09-30.22,32.29-44.11c3.19-13.89,1.69-18.02,1.69-18.02L113.69,45.18z" />
          <path fill={skin.body} d="M82.53,36.17c0,0-7.13,0.94-10.89,13.51s-1.69,22.52-10.14,33.41S45.36,98.11,31.85,95.48 c-18.46-3.59-17.27-17.1-22.9-17.83C4.63,77.09,2,90.98,8.57,102.05s19.33,19.71,33.22,21.02c13.89,1.31,38.1-6.57,51.62-27.41 S108.62,60,109,50.62S96.42,36.35,96.42,36.35L82.53,36.17z" />
          <path fill={skin.shine} d="M86.1,49.92c-3.1-2.39-7.04,1.27-8.59,7.04c-1.55,5.77-1.69,10.7-2.53,13.51s-3.1,6.76-0.14,8.45 c2.96,1.69,5.91-3.8,7.04-8.02c1.13-4.22,2.11-10,3.66-12.81S88.54,51.8,86.1,49.92z" />
          <path fill={skin.shine} d="M72.77,82.53c-3.19-1.13-3.85,1.6-4.41,2.44s-1.6,2.91,0.19,4.04c1.99,1.26,3.57-0.19,4.5-1.6 C73.99,86,74.59,83.17,72.77,82.53z" />
          <path fill={skin.stem} d="M85.06,38.61c2.35,2.25-0.94,4.5,0.75,5.82c1.99,1.55,7.6-1.6,12.2-0.09s4.41,6.95,7.79,7.32 c3.38,0.38,3.28-2.82,7.88-2.16c4.6,0.66,6.76,6.66,9.01,6.01s1.03-8.07-4.41-13.23c-4.34-4.11-7.23-4.97-7.51-6.95 c-0.28-1.97,1.78-11.07,2.44-15.58c0.66-4.5,0.47-10.7-5.16-13.51c-5.63-2.82-10.42-0.19-11.36,1.41c-1.14,1.93-0.73,4.64,4.04,2.82 c4.41-1.69,7.41,2.35,6.85,6.29s-3.57,9.57-5.35,11.83s-2.72,3.57-4.04,3.85c-1.31,0.28-5.63-0.47-9.67-0.28 c-4.81,0.22-9.85,2.63-9.2,4.6S83.23,36.85,85.06,38.61z" />
        </>
      ) : <Flame />}
    </svg>
  );
}

/** Several can be on screen at once, so each gets its own gradient ids. */
function Flame() {
  const id = useId().replace(/:/g, '');
  const outer = id + 'o', inner = id + 'i';
  return (
    <>
      <radialGradient id={outer} cx="68.884" cy="124.296" r="70.587" gradientTransform="rotate(-179.751 65.907 -39.816)scale(1 -1.64082)" gradientUnits="userSpaceOnUse">
      <stop offset=".314" stopColor="#ff9800"/>
      <stop offset=".662" stopColor="#ff6d00"/>
      <stop offset=".972" stopColor="#f44336"/>
      </radialGradient>
      <path fill={`url(#${outer})`} d="M35.56 40.73c-.57 6.08-.97 16.84 2.62 21.42c0 0-1.69-11.82 13.46-26.65c6.1-5.97 7.51-14.09 5.38-20.18c-1.21-3.45-3.42-6.3-5.34-8.29c-1.12-1.17-.26-3.1 1.37-3.03c9.86.44 25.84 3.18 32.63 20.22c2.98 7.48 3.2 15.21 1.78 23.07c-.9 5.02-4.1 16.18 3.2 17.55c5.21.98 7.73-3.16 8.86-6.14c.47-1.24 2.1-1.55 2.98-.56c8.8 10.01 9.55 21.8 7.73 31.95c-3.52 19.62-23.39 33.9-43.13 33.9c-24.66 0-44.29-14.11-49.38-39.65c-2.05-10.31-1.01-30.71 14.89-45.11c1.18-1.08 3.11-.12 2.95 1.5"/>
      <radialGradient id={inner} cx="64.921" cy="54.062" r="73.86" gradientTransform="rotate(90.579 18.654 7.312)scale(1 -.7525)" gradientUnits="userSpaceOnUse">
      <stop offset=".214" stopColor="#fff176"/>
      <stop offset=".328" stopColor="#fff27d"/>
      <stop offset=".487" stopColor="#fff48f"/>
      <stop offset=".672" stopColor="#fff7ad"/>
      <stop offset=".793" stopColor="#fff9c4"/>
      <stop offset=".822" stopColor="#fff8bd" stopOpacity=".804"/>
      <stop offset=".863" stopColor="#fff6ab" stopOpacity=".529"/>
      <stop offset=".91" stopColor="#fff38d" stopOpacity=".209"/>
      <stop offset=".941" stopColor="#fff176" stopOpacity="0"/>
      </radialGradient>
      <path fill={`url(#${inner})`} d="M76.11 77.42c-9.09-11.7-5.02-25.05-2.79-30.37c.3-.7-.5-1.36-1.13-.93c-3.91 2.66-11.92 8.92-15.65 17.73c-5.05 11.91-4.69 17.74-1.7 24.86c1.8 4.29-.29 5.2-1.34 5.36c-1.02.16-1.96-.52-2.71-1.23a16.1 16.1 0 0 1-4.44-7.6c-.16-.62-.97-.79-1.34-.28c-2.8 3.87-4.25 10.08-4.32 14.47C40.47 113 51.68 124 65.24 124c17.09 0 29.54-18.9 19.72-34.7c-2.85-4.6-5.53-7.61-8.85-11.88"/>
    </>
  );
}
