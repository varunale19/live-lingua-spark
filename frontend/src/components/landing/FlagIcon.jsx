import React from "react";
import * as FlagIcons from "country-flag-icons/react/3x2";

/**
 * Decodes a Unicode flag emoji (two regional indicator symbols) back into its
 * ISO 3166-1 alpha-2 country code, e.g. "🇮🇳" -> "IN".
 */
function flagEmojiToCountryCode(flagEmoji) {
  if (!flagEmoji) return null;
  const codePoints = Array.from(flagEmoji).map((char) => char.codePointAt(0));
  if (codePoints.length !== 2) return null;
  const letters = codePoints.map((cp) => String.fromCharCode(cp - 0x1f1e6 + 65));
  return /^[A-Z]{2}$/.test(letters.join("")) ? letters.join("") : null;
}

/**
 * Renders a real SVG country flag for a given flag emoji, instead of relying on
 * OS/browser emoji font support (which renders flag emoji as boxed letter codes
 * on many platforms, e.g. Windows).
 */
export const FlagIcon = ({ flag, className = "" }) => {
  const code = flagEmojiToCountryCode(flag);
  const Flag = code ? FlagIcons[code] : null;

  if (!Flag) {
    return (
      <span className={`flex items-center justify-center ${className}`} aria-hidden>
        {flag}
      </span>
    );
  }

  return <Flag title={code} className={className} />;
};
