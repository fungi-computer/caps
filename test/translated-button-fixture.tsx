import { Mail } from "lucide-react";
import { useState } from "react";
import { createRoot } from "react-dom/client";

import { Button } from "../src/components/button.js";
import { CodeInput } from "../src/components/code-input.js";
import { NamesGallery } from "./translated-names-gallery.js";
import "../dist/styles.css";

function Example() {
  const [busy, setBusy] = useState(
    new URLSearchParams(window.location.search).has("busy"),
  );
  const count = 2;
  const [code, setCode] = useState("12");
  return (
    <main className="grid justify-items-start gap-md p-lg">
      <button
        type="button"
        id="toggle"
        onClick={() => {
          setBusy((now) => !now);
        }}
      >
        Toggle
      </button>
      <div
        id="cases"
        className="flex flex-wrap items-center gap-md bg-base-100 p-sm"
      >
        <Button loading={busy}>Send code</Button>
        <Button loading={busy} variant="outline">
          <Mail aria-hidden="true" />
          Send code
        </Button>
        <Button loading={busy} loadingLabel="Sending…">
          Send code
        </Button>
        <Button loading={busy} loadingLabel={busy ? "Sending…" : undefined}>
          Send code
        </Button>
        <Button loading={busy} variant="ghost">
          Send {count} codes
        </Button>
        <Button variant="secondary">
          {busy ? <Mail aria-hidden="true" /> : null}
          Send code
        </Button>
      </div>
      <div id="code" className="w-full max-w-(--container-sm)">
        <p>Enter the code we sent to your email address.</p>
        <CodeInput aria-label="Code" value={code} onValueChange={setCode} />
      </div>
    </main>
  );
}

const root = document.getElementById("root");
if (root)
  createRoot(root).render(
    new URLSearchParams(window.location.search).has("names") ? (
      <NamesGallery />
    ) : (
      <Example />
    ),
  );
