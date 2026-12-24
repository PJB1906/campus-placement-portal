/** A picture of the app itself, once as it looks in light and once in dark. Only the one that fits is loaded. */
import Image, { type StaticImageData } from "next/image";

export type Picture = { light: StaticImageData; dark: StaticImageData };

export function AppPicture({
  picture,
  alt,
  sizes,
  className = "",
}: {
  picture: Picture;
  alt: string;
  /** How wide it is shown, so that the browser asks for a file of the right size. */
  sizes: string;
  className?: string;
}) {
  return (
    <>
      <Image src={picture.light} alt={alt} sizes={sizes} className={`in-light ${className}`} />
      <Image src={picture.dark} alt={alt} sizes={sizes} className={`in-dark ${className}`} />
    </>
  );
}
