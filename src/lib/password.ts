import {
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";

function derive(
  password: string,
  salt: string
): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 64, (error, value) => {
      if (error) reject(error);
      else resolve(value);
    });
  });
}

export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString("hex");
  const hash = await derive(password, salt);

  return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(
  password: string,
  encoded: string
) {
  const [salt, hex] = encoded.split(":");

  if (
    !salt ||
    !hex ||
    !/^[a-f0-9]{32}$/.test(salt) ||
    !/^[a-f0-9]{128}$/.test(hex)
  ) {
    return false;
  }

  return timingSafeEqual(
    await derive(password, salt),
    Buffer.from(hex, "hex")
  );
}