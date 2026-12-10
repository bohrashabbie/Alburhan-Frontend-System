import Image from "next/image";

/** The Al-Burhan logo (emblem, Arabic and English name). On a narrow screen the large one shows
 * only the emblem, so the top bar keeps room for search. */
export function Brand({ large = false }: { large?: boolean }) {
  const height = large ? 40 : 30;
  return (
    <span className="inline-flex items-center" title="Al-Burhan Regional Co.">
      <Image
        src="/brand/al-burhan-logo.png"
        alt="Al-Burhan Regional Co."
        width={881}
        height={192}
        priority
        unoptimized
        className={large ? "hidden w-auto sm:block" : "w-auto"}
        style={{ height }}
      />
      {large ? (
        <Image
          src="/brand/al-burhan-mark.png"
          alt="Al-Burhan Regional Co."
          width={194}
          height={192}
          priority
          unoptimized
          className="w-auto sm:hidden"
          style={{ height }}
        />
      ) : null}
    </span>
  );
}
