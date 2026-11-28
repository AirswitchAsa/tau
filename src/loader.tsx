/** The mark, a Ricker wavelet, as on the page's icon. */
const WAVELET =
  "M2.0 19.6L2.5 19.7L3.0 19.8L3.5 19.9L4.0 20.1L4.5 20.4L5.0 20.8L5.5 21.2L6.0 21.8L6.5 22.4L7.0 23.2L7.5 24.0L8.0 24.8L8.5 25.6L9.0 26.2L9.5 26.6L10.0 26.6L10.5 26.1L11.0 25.2L11.5 23.6L12.0 21.5L12.5 19.0L13.0 16.0L13.5 13.0L14.0 10.0L14.5 7.4L15.0 5.3L15.5 4.0L16.0 3.5L16.5 4.0L17.0 5.3L17.5 7.4L18.0 10.0L18.5 13.0L19.0 16.0L19.5 19.0L20.0 21.5L20.5 23.6L21.0 25.2L21.5 26.1L22.0 26.6L22.5 26.6L23.0 26.2L23.5 25.6L24.0 24.8L24.5 24.0L25.0 23.2L25.5 22.4L26.0 21.8L26.5 21.2L27.0 20.8L27.5 20.4L28.0 20.1L28.5 19.9L29.0 19.8L29.5 19.7L30.0 19.6";

export function Loader() {
  return (
    <div className="loader" role="status" aria-label="Loading">
      <svg viewBox="0 0 32 32" width="56" height="56" aria-hidden>
        <path d={WAVELET} pathLength={1} />
      </svg>
    </div>
  );
}
