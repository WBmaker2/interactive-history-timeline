import { useEffect, useState } from "react";

type EventImageProps = {
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
  width?: number;
  height?: number;
  loading?: "eager" | "lazy";
};

export function EventImage({
  src,
  alt,
  className,
  fallbackClassName = "event-image-fallback",
  width,
  height,
  loading = "eager"
}: EventImageProps) {
  const [hasImageError, setHasImageError] = useState(false);

  useEffect(() => {
    setHasImageError(false);
  }, [src]);

  if (!src || hasImageError) {
    return (
      <span
        className={fallbackClassName}
        aria-hidden={alt ? undefined : true}
        {...(alt ? { role: "img", "aria-label": `${alt} 이미지를 불러올 수 없습니다.` } : {})}
      >
        史
      </span>
    );
  }

  return (
    <img
      className={className}
      src={src}
      alt={alt}
      width={width}
      height={height}
      loading={loading}
      referrerPolicy="no-referrer"
      onError={() => setHasImageError(true)}
    />
  );
}
