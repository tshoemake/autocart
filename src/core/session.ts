import { CookieJar, Cookie } from 'tough-cookie';
import { readFile, writeFile, mkdir } from 'fs/promises';
import { dirname } from 'path';
import type { SessionConfig } from '../config/schema.js';

interface SerializedCookieJar {
  cookies: Array<{
    key: string;
    value: string;
    domain: string;
    path: string;
    expires: string | null;
    httpOnly: boolean;
    secure: boolean;
    sameSite: string;
  }>;
}

export class SessionManager {
  private cookieJar: CookieJar;
  private cookieFile: string;
  private persistSession: boolean;

  constructor(config: SessionConfig) {
    this.cookieFile = config.cookieFile;
    this.persistSession = config.persistSession;
    this.cookieJar = new CookieJar();
  }

  /**
   * Initialize the session, loading cookies from disk if available
   */
  async initialize(): Promise<CookieJar> {
    if (this.persistSession) {
      await this.loadCookies();
    }
    return this.cookieJar;
  }

  /**
   * Get the cookie jar
   */
  getCookieJar(): CookieJar {
    return this.cookieJar;
  }

  /**
   * Load cookies from disk
   */
  private async loadCookies(): Promise<void> {
    try {
      const data = await readFile(this.cookieFile, 'utf-8');
      const parsed: SerializedCookieJar = JSON.parse(data);

      for (const cookieData of parsed.cookies) {
        const cookie = new Cookie({
          key: cookieData.key,
          value: cookieData.value,
          domain: cookieData.domain,
          path: cookieData.path,
          expires: cookieData.expires ? new Date(cookieData.expires) : undefined,
          httpOnly: cookieData.httpOnly,
          secure: cookieData.secure,
          sameSite: cookieData.sameSite as 'strict' | 'lax' | 'none' | undefined,
        });

        const url = `https://${cookieData.domain}${cookieData.path}`;
        await this.cookieJar.setCookie(cookie, url);
      }
    } catch (error) {
      // File doesn't exist or is invalid, start fresh
      // This is expected on first run
    }
  }

  /**
   * Save cookies to disk
   */
  async saveCookies(): Promise<void> {
    if (!this.persistSession) {
      return;
    }

    try {
      // Ensure directory exists
      const dir = dirname(this.cookieFile);
      await mkdir(dir, { recursive: true });

      // Serialize cookies
      const cookies = await this.cookieJar.serialize();
      const serialized: SerializedCookieJar = {
        // Filter out cookies with invalid/undefined expires to prevent corruption
        cookies: cookies.cookies
          .filter((c) => {
            // Skip cookies with "undefined" or invalid expires
            if (c.expires === 'undefined' || c.expires === undefined) {
              return false;
            }
            // Skip cookies that would fail Date parsing
            if (c.expires && isNaN(new Date(c.expires).getTime())) {
              return false;
            }
            return true;
          })
          .map((c) => ({
            key: c.key,
            value: c.value,
            domain: c.domain || '',
            path: c.path || '/',
            expires: c.expires ? String(c.expires) : null,
            httpOnly: c.httpOnly || false,
            secure: c.secure || false,
            sameSite: c.sameSite || 'lax',
          })),
      };

      await writeFile(this.cookieFile, JSON.stringify(serialized, null, 2));
    } catch (error) {
      // Log but don't throw - cookie persistence is not critical
      console.error('Failed to save cookies:', error);
    }
  }

  /**
   * Clear all cookies
   */
  async clearCookies(): Promise<void> {
    this.cookieJar = new CookieJar();
    if (this.persistSession) {
      try {
        await writeFile(this.cookieFile, JSON.stringify({ cookies: [] }));
      } catch {
        // Ignore errors clearing cookie file
      }
    }
  }
}
