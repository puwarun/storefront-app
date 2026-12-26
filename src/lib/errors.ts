/** An expected failure whose Thai message is safe to show to the user. */
export class UserError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "UserError";
  }
}

/** A database failure without the values involved: those can be a customer's name, phone or address. */
export class DbError extends Error {
  constructor(
    readonly code: string,
    readonly constraint: string | undefined,
    query: string | undefined,
  ) {
    super(`database error ${code}${constraint ? ` on ${constraint}` : ""}${query ? `: ${query}` : ""}`);
    this.name = "DbError";
  }
}
