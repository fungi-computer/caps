import type { AnyFormApi } from "@tanstack/react-form";
import {
  WhistleActionError,
  type WhistleCommand,
} from "@fungi.computer/whistle";
import { parseJsonObject } from "@fungi.computer/whistle/wire";
import * as z from "zod";
import { fieldError } from "./form-error.js";

/** A live TanStack form contributed through the ordinary Whistle command door. */
export type FormCommandOptions<Fields extends z.ZodRawShape> = Pick<
  WhistleCommand,
  "id" | "title" | "category" | "description" | "projections" | "availability"
> & {
  /** The exact form rendered for the person, never a copy of its values. */
  form: AnyFormApi;
  /** Explicitly exposed validators, without defaults or secret values. */
  fields: z.ZodObject<Fields>;
};

/**
 * Bind set/submit to one mounted TanStack form. Contribute this command with
 * Agar's registerCatalog (or Whistle.contribute with host-owned source authority),
 * disposing it on unmount. Unclassified native contributions refuse Agents.
 * Submit handlers must throw or keep refusals in TanStack's error map; resolving
 * without a refusal means that the normal submit handler finished.
 */
export function formCommand<Fields extends z.ZodRawShape>(
  options: FormCommandOptions<Fields>,
): WhistleCommand {
  const { form, fields, ...command } = options;
  // Zod owns traversal, including nested/reused schemas and metadata defaults.
  // Reject before either schema can publish a value or fill an omitted field.
  const fieldSchema = z.toJSONSchema(fields, {
    override: ({ jsonSchema }) => {
      if (Object.hasOwn(jsonSchema, "default"))
        throw new WhistleActionError(
          "form_schema_default",
          "Form field schemas must not contain defaults. Keep initial values in the rendered form.",
        );
    },
  });
  const input = z.discriminatedUnion("operation", [
    z.strictObject({
      operation: z.literal("set"),
      values: fields.partial().strict(),
    }),
    z.strictObject({ operation: z.literal("submit") }),
  ]);
  const errors = (): string[] => {
    const messages = Object.entries(form.state.fieldMeta).flatMap(
      ([name, meta]) => {
        const message = meta === undefined ? undefined : fieldError(meta);
        return message === undefined ? [] : [`${name}: ${message}`];
      },
    );
    const message = fieldError({ errors: form.state.errors });
    if (message !== undefined) messages.push(message);
    return messages;
  };
  return {
    ...command,
    action: {
      inputSchema: parseJsonObject({
        ...z.toJSONSchema(input),
        "x-whistle-form": fieldSchema,
      }),
    },
    handler: async ({ arguments: args, signal }) => {
      signal?.throwIfAborted();
      const parsed = input.safeParse(args);
      if (!parsed.success)
        throw new WhistleActionError(
          "invalid_form_values",
          parsed.error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; "),
        );
      if (form.state.isSubmitting)
        throw new WhistleActionError(
          "form_busy",
          "This form is already submitting. Wait for it to finish.",
        );
      if (parsed.data.operation === "set") {
        for (const [field, value] of Object.entries(parsed.data.values))
          form.setFieldValue(field, value);
        await form.validate("change");
        await form.validateAllFields("change");
        return { set: Object.keys(parsed.data.values), errors: errors() };
      }
      await form.handleSubmit();
      const messages = errors();
      if (messages.length > 0 || !form.state.isSubmitSuccessful)
        throw new WhistleActionError(
          "form_validation_failed",
          messages.join("; ") ||
            "The form could not be submitted. Check its fields and try again.",
          { errors: messages },
        );
      return { submitted: true };
    },
  };
}
