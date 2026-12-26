import { ImageSquareIcon } from "@phosphor-icons/react/dist/ssr";

/** Small copy for cards and lists, full size for the product page. */
export function Photo({ file, alt, small, className = "", eager }: { file: string | null; alt: string; small?: boolean; className?: string; eager?: boolean }) {
  if (!file) {
    return (
      <span className={`flex items-center justify-center bg-tile text-soft ${className}`}>
        <ImageSquareIcon size={32} aria-hidden />
      </span>
    );
  }
  // Already resized and converted when uploaded, so the Next.js optimizer has nothing to add.
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/images/${file}${small ? "?s=1" : ""}`} alt={alt} loading={eager ? "eager" : "lazy"} className={`bg-tile object-cover ${className}`} />;
}
