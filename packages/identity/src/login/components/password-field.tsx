import { Eye, EyeOff } from "lucide-react";
import { useState, type InputHTMLAttributes } from "react";

import { FIELD_CLASS } from "../classes";

/** A password field with a way to see what was typed. The button says what it will do, not what it shows. */
export function PasswordField({ show, hide, ...input }: InputHTMLAttributes<HTMLInputElement> & { show: string; hide: string }) {
  const [revealed, setRevealed] = useState(false);
  return (
    <div className="relative flex items-center">
      <input {...input} type={revealed ? "text" : "password"} className={`${FIELD_CLASS} pr-12`} />
      <button
        type="button"
        aria-label={revealed ? hide : show}
        aria-controls={input.id}
        onClick={() => setRevealed((now) => !now)}
        className="absolute right-1.5 flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-hover hover:text-foreground"
      >
        {revealed ? <EyeOff className="size-[18px]" aria-hidden /> : <Eye className="size-[18px]" aria-hidden />}
      </button>
    </div>
  );
}
