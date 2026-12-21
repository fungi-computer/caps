// @vitest-environment jsdom
import { useForm } from "@tanstack/react-form";
import {
  createWhistle,
  WhistleAgentAuthority,
  type WhistleJsonValue,
  type WhistleRuntime,
} from "@fungi.computer/whistle";
import { act, useEffect } from "react";
import { afterEach, expect, it } from "vitest";
import * as z from "zod";
import { formCommand } from "./form-command.js";
import { cleanup, fireInput, render } from "./test-utils/index.js";

afterEach(cleanup);
const fields = z.object({ name: z.string() });
const automaticAuthority = new WhistleAgentAuthority("automatic");
const key = { namespace: "profile", id: "save" };
function Profile({
  whistle,
  save,
  exposedFields = fields,
  authority = automaticAuthority,
}: {
  whistle: WhistleRuntime;
  authority?: WhistleAgentAuthority | null;
  exposedFields?: z.ZodObject<z.ZodRawShape>;
  save: (name: string) => Promise<void>;
}) {
  const form = useForm({
    defaultValues: { name: "" },
    validators: {
      onSubmitAsync: ({ value }) =>
        Promise.resolve(
          value.name.length < 2
            ? "Name needs at least two letters."
            : undefined,
        ),
    },
    onSubmit: ({ value }) => save(value.name),
  });
  useEffect(() => {
    const contribution = {
      sourceId: "profile",
      namespace: "profile",
      commands: [
        formCommand({
          id: "save",
          title: "Save profile",
          category: "Profile",
          projections: { agent: {} },
          form,
          fields: exposedFields,
        }),
      ],
    };
    if (authority !== null)
      Object.assign(contribution, { agentAuthority: authority });
    const lease = whistle.contribute(contribution);
    return () => {
      lease.dispose();
    };
  }, [authority, exposedFields, form, whistle]);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void form.handleSubmit();
      }}
    >
      <form.Field name="name">
        {(field) => (
          <input
            aria-label="Name"
            value={field.state.value}
            onChange={(event) => {
              field.handleChange(event.currentTarget.value);
            }}
          />
        )}
      </form.Field>
      <button type="submit">Save</button>
    </form>
  );
}

it("Agent writes and human edits share one rendered TanStack form, and submit awaits its real handler", async () => {
  const whistle = createWhistle();
  const saved: string[] = [];
  const view = render(
    <Profile
      whistle={whistle}
      save={(name) => {
        saved.push(name);
        return Promise.resolve();
      }}
    />,
  );
  const input = view.container.querySelector("input");
  if (!input) throw new Error("Missing name control");
  const run = (argumentsValue: WhistleJsonValue) =>
    whistle.execute(key, { origin: "agent", arguments: argumentsValue });
  let outcome;
  await act(async () => {
    outcome = await run({ operation: "submit" });
  });
  expect(outcome).toMatchObject({
    status: "failed",
    error: {
      code: "form_validation_failed",
      message: "Name needs at least two letters.",
    },
  });
  expect(saved).toEqual([]);
  await act(async () => {
    outcome = await run({ operation: "set", values: { name: "Agent" } });
  });
  expect(outcome).toMatchObject({ status: "handled" });
  expect(input.value).toBe("Agent");
  act(() => {
    fireInput(input, "Human override");
  });
  await act(async () => {
    outcome = await run({ operation: "submit" });
  });
  expect(outcome).toMatchObject({
    status: "handled",
    result: { submitted: true },
  });
  expect(saved).toEqual(["Human override"]);
  whistle.close();
});

it("a malformed field batch changes no fields, and a submit failure keeps its cause", async () => {
  const whistle = createWhistle();
  const view = render(
    <Profile
      whistle={whistle}
      save={() => Promise.reject(new Error("Profile storage is unavailable"))}
    />,
  );
  const input = view.container.querySelector("input");
  if (!input) throw new Error("Missing name control");
  let outcome;
  await act(async () => {
    outcome = await whistle.execute(key, {
      origin: "agent",
      arguments: {
        operation: "set",
        values: { name: "Changed", hidden: true },
      },
    });
  });
  expect(outcome).toMatchObject({
    status: "failed",
    error: { code: "invalid_form_values" },
  });
  expect(input.value).toBe("");
  await act(async () => {
    await whistle.execute(key, {
      origin: "agent",
      arguments: { operation: "set", values: { name: "Levi" } },
    });
  });
  await act(async () => {
    outcome = await whistle.execute(key, {
      origin: "agent",
      arguments: { operation: "submit" },
    });
  });
  expect(outcome).toMatchObject({
    status: "failed",
    error: { message: "Profile storage is unavailable" },
  });
  cleanup();
  expect(
    await whistle.execute(key, {
      origin: "agent",
      arguments: { operation: "submit" },
    }),
  ).toEqual({ status: "missing" });
  whistle.close();
});

it("an in-flight submit cannot be overwritten by a second Agent call", async () => {
  const whistle = createWhistle();
  let markStarted: (() => void) | undefined;
  let finish: (() => void) | undefined;
  const started = new Promise<void>((resolve) => {
    markStarted = resolve;
  });
  const release = new Promise<void>((resolve) => {
    finish = resolve;
  });
  const saved: string[] = [];
  const view = render(
    <Profile
      whistle={whistle}
      save={async (name) => {
        markStarted?.();
        await release;
        saved.push(name);
      }}
    />,
  );
  let first: ReturnType<typeof whistle.execute> | undefined;
  try {
    await act(async () => {
      await whistle.execute(key, {
        origin: "agent",
        arguments: { operation: "set", values: { name: "First" } },
      });
    });
    await act(async () => {
      first = whistle.execute(key, {
        origin: "agent",
        arguments: { operation: "submit" },
      });
      await started;
    });
    let busy;
    await act(async () => {
      busy = await whistle.execute(key, {
        origin: "agent",
        arguments: { operation: "set", values: { name: "Overwrite" } },
      });
    });
    expect(busy).toMatchObject({
      status: "failed",
      error: { code: "form_busy" },
    });
    expect(view.container.querySelector("input")?.value).toBe("First");
    await act(async () => {
      finish?.();
      await first;
    });
    expect(saved).toEqual(["First"]);
  } finally {
    finish?.();
    await first;
    whistle.close();
  }
});

it.each([null, new WhistleAgentAuthority("human")])(
  "an unclassified or human-class host-native form refuses Agent submission before its real submit handler",
  async (authority) => {
    const whistle = createWhistle();
    const saved: string[] = [];
    render(
      <Profile
        whistle={whistle}
        authority={authority}
        save={(name) => {
          saved.push(name);
          return Promise.resolve();
        }}
      />,
    );
    await act(async () => {
      await whistle.execute(key, {
        origin: "browser",
        arguments: { operation: "set", values: { name: "Human" } },
      });
    });
    const outcome = await whistle.execute(key, {
      origin: "agent",
      arguments: { operation: "submit" },
    });
    expect(outcome).toMatchObject({
      status: "failed",
      error: { code: "human_confirmation_required" },
    });
    expect(saved).toEqual([]);
    await act(async () => {
      expect(
        await whistle.execute(key, {
          origin: "browser",
          arguments: { operation: "submit" },
        }),
      ).toMatchObject({ status: "handled" });
    });
    expect(saved).toEqual(["Human"]);
    whistle.close();
  },
);

it.each([
  z.object({ name: z.string().default("private-test-default") }),
  z.object({
    name: z.object({ nested: z.string().default("private-test-default") }),
  }),
  z.object({ name: z.array(z.string().default("private-test-default")) }),
  z.object({ name: z.string().meta({ default: "private-test-default" }) }),
])(
  "rejects default-bearing field schemas before publishing any discovery values",
  (exposedFields) => {
    const whistle = createWhistle();
    expect(() =>
      render(
        <Profile
          whistle={whistle}
          exposedFields={exposedFields}
          save={() => Promise.resolve()}
        />,
      ),
    ).toThrow("Form field schemas must not contain defaults");
    expect(whistle.snapshot().agent).toEqual([]);
    expect(JSON.stringify(whistle.snapshot())).not.toContain(
      "private-test-default",
    );
    whistle.close();
  },
);
