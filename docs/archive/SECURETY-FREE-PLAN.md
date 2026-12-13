# MSAP Portal — Free & Hosting-Independent Plan

**Goal:** Portal runs forever using just `portal.msapakistan.org` domain + free resources, independent of Hostinger or any hosting provider.

## Philosophy
- **No paid services ever** (except optional domain renewal ~$12/yr)
- **Portable code** - runs anywhere Node.js runs
- **Database portability** - data moves with us
- **Self-contained** - no external services required for basic function

---

## Step 1: Make Code 100% Environment-Driven

### Current Issues (Fix These)
1. Hardcoded port 3000 → Make configurable
2. Empty DATABASE_URL → Make configurable with fallback
3. Hardcoded SMTP details → Make configurable
4. Hardcoded portal URL → Make configurable

### Fix: Update `.env` template
```env
# ===========================================
# DOMAIN & PORT - CHANGE ANYTIME
# ===========================================
PORTAL_DOMAIN=portal.msapakistan.org
PORTAL_BASE_URL=https://${PORTAL_DOMAIN}
PORT=3000  # Can be overridden: PORT=8080 or PORT=3000

# ===========================================
# DATABASE - CHOOSE FREE PROVIDER
# ===========================================
# OPTIONS (pick ONE, comment others):
#   A) Supabase (free tier):  postgres://postgres:password@db.supabase.io:5454/postgres
#   B) Railway (free tier):  mysql://user:pass@mysql.railway.app:3306/db
#   C) Railway (Postgres): postgresql://user:pass@postgres.railway.app:5432/db
#   D) Fly.io (free):    postgresql://flyuser:flies@internal:/flydb
#   D) SQLite (local):   sqlite:./data/portal.db (file-based, backs up easily)
#   E) None (in-memory): MEMORY_DB=true (for testing only, loses on restart)
#
# DEFAULT: Use SQLite for maximum portability (backs up as single file)
DATABASE_URL=sqlite:./data/portal.db

# ===========================================
# SMTP / EMAIL - OPTIONAL FOR BETA
# ===========================================
# Leave SMTP_HOST empty for "log mode" (emails logged to console, not sent)
# This means NO email server needed - perfect for beta without SMTP
SMTP_HOST=  # Empty = log mode (recommended for beta)
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASSWORD=
SMTP_FROM_NAME=MSA Pakistan
FROM_EMAIL=nom-reply@${PORTAL_DOMAIN}.replace(".", "-")  # Auto-generated

# ===========================================
# SECURITY
# ===========================================
# JWT Secret - change if you want, but keep it stable for session continuity
JWT_SECRET=msap-portal-beta-2026-this-should-be-long-and-random

# ===========================================
# FEATURE FLAGS - Control what works
# ===========================================
# Set to false to disable features without removing code
FEATURE_MEMBERSHIP_APPLY=true
FEATURE_MEMBERSHIP_APPROVE=true  # Requires role check (we fixed this!)
FEATURE_MEMBERSHIP_REJECT=true
FEATURE_CMS_PAGES=true
FEATURE_VOTING=true
FEATURE_EMAIL_LOGGING=true  # Set false if SMTP not configured
```

### Fix: Update `server/_core/index.ts` port handling
```typescript
// Find and replace the hardcoded port:
const port = 3000;  // → const port = parseInt(process.env.PORT) || 3000;
```

### Fix: Update `vite.config.ts`
```typescript
// Find and replace:
port: 3000,  // → port: parseInt(process.env.PORT) || 3000,
strictPort: false,  // → strictPort: false (allows any port)
```

---

## Step 2: Choose Free Database Strategy

### Option A: SQLite (RECOMMENDED - Maximum Portability)
**Pros:** 
- Single `.db` file that backs up easily
- Works locally, on servers, on any hosting
- No external service needed
- Data persists across app restarts

**Cons:**
- Requires `better-sqlite3` npm package
- Migration between types harder

**Setup:**
1. `npm install better-sqlite3`
2. Create `data/` folder (ignored by git, backed up manually)
3. The app creates tables automatically on first start

**Backup:** Just copy `data/portal.db` file anywhere

### Option B: Supabase Free Tier
**Pros:** 
- Real PostgreSQL in cloud
- Web dashboard, API, authentication
- 500MB storage free

**Cons:**
- Requires account signup
- Data stored externally
- Vendor lock-in (migrate later if needed)

**Setup:**
1. Sign up at supabase.com (free)
2. Create new project
3. Get connection string from Settings → Database
4. Update `DATABASE_URL` in `.env`

### Option C: File-Based JSON (Simplest Start)
**Pros:**
- No npm packages needed
- Data is just JSON files
- Easy to backup/export/import

**Cons:**
- Not concurrent-safe (simple app only)
- No querying capability
- For beta only, not production

**Setup:**
- Data stored in `data/members.json`, `data/applications.json`
- Read/write via simple fs operations
- Good for first 10-20 beta testers

---

## Step 3: Free Hosting Options (Choose One)

### Option 1: Vercel (Easiest Deployment)
**Pros:** 
- Deploy via Git
- Free tier includes HTTPS domain
- Automatic deployments on push
- Great for Next.js/Node.js

**Cons:**
- Cold starts on free tier
- Limited functions time (10s max)
- Not ideal for long-running processes

**Deploy:**
```bash
# Install Vercel CLI: npm i -g vercel
vercel --prod  # Follow prompts
# Or connect GitHub repo to Vercel dashboard
```

**Custom domain:** In Vercel dashboard → Domains → Add `portal.msapakistan.org`

**Note:** Will need to configure to serve Node.js app properly (create vercel.json)

### Option 2: Netlify (Similar to Vercel)
**Pros:** 
- Free tier good
- Custom domains easy
- Form handling (not needed here)

**Deploy:** Drag-drop `dist/` folder or connect Git

### Option 3: Railway (Good for Databases)
**Pros:**
- Free database included
- Easy environment variables
- Good documentation

**Cons:** 
- Free tier has limitations
- May need credit card for verification

**Deploy:** 
```bash
npm i -g railway
railway up  # Follow prompts
```

### Option 4: Fly.io (Developer-Friendly)
**Pros:**
- $5/month credits (often enough for free)
- Multiple regions
- Good documentation

**Cons:** 
- Requires account setup
- CLI-based deployment

---

## Step 4: Domain Configuration (Works Anywhere)

### Your Domain: `portal.msapakistan.org`

**Always keep domain registered with Namecheap/Porkbun/etc** (~$8/yr)
- Don't let it expire!
- Use auto-renew

### Point Domain to Current Hosting

**If on Vercel/Netlify:**
1. In domain registrar → DNS → Nameservers
2. Set to: `ns1.vercel-dns.com`, `ns2.vercel-dns.com`
3. Or use CNAME: `your-app.vercel.app → portal.msapakistan.org`

**If self-hosted (VPS, etc.):**
1. A record: `@` → Your server IP
2. Or `www` → Your server IP

### Making Domain Truly Independent:
- Register domain with cheap registrar (Namecheap, Porkbun)
- Point DNS wherever hosting is
- Can switch hosts by changing DNS, no domain transfer needed

---

## Step 5: Data Persistence Strategy

### For SQLite (Option A):
1. **Backup:** Copy `data/portal.db` to Google Drive/Dropbox/USB stick
2. **Export:** If need to move to another DB:
   ```bash
   # Export SQLite to SQL:
   sqlite3 data/portal.db .schema > schema.sql
   sqlite3 data/portal.db .dump > dump.sql
   
   # Import to PostgreSQL later:
   psql < dump.sql
   ```

3. **Manual sync:** Since SQLite is just one file, simply copy it to new server

### For Supabase:
- Use Supabase dashboard Backup feature (automated)
- Or `pg_dump` manually if needed

### For JSON files:
- Backup `data/` folder to cloud storage
- Simple copy/paste to new setup

### Critical: Session/Auth Persistence
- JWT secrets must remain stable, OR
- Implement password-based login (not just session cookies)
- Or accept that users log in fresh after DB migration

---

## Step 6: Free SMTP / Email Strategy

### For Beta: Log Mode (RECOMMENDED)
```env
SMTP_HOST=  # Empty = emails logged to console, NOT sent
```
**Benefit:** Zero SMTP setup needed. 
- Password setup emails appear in server console
- Testers can see their setup tokens
- Or disable password setup, use manual login

### If You Want Real Email:
**Free option: Gmail App**
1. Create Gmail account: `portal-msap@yourdomain` (or similar)
2. Enable "App passwords" in Google Account settings
3. Use as `SMTP_USER` and `SMTP_PASSWORD`
4. Or use Ethereal.email (no real email sent, just fake preview)

**Cost:** $0, just a Gmail account

---

## Step 6: Deployment Workflow

### Initial Setup (First Time):
```bash
# 1. Setup local environment
cp .env.example .env  # If template exists
npm install better-sqlite3  # If using SQLite

# 2. Build
npm run build  # or: npx vite build

# 3. Start locally
PORT=3000 node dist/index.js

# 4. Verify works at http://localhost:3000
```

### Deploy to Free Hosting:
**If Vercel:**
```bash
vercel --prod  # Or connect GitHub
```

**If Self-hosted (VPS/Railway/Fly):**
```bash
# Upload dist/ folder to your hosting
# Or use their CLI
# Start: node dist/index.js
```

### After Deploy:
- Wait for HTTPS SSL (Vercel/Netlify auto-provides)
- Test: `https://portal.msapakistan.org`
- Check all features work

---

## Step 7: Switching Hosting Providers (Zero Downtime)

### The Scenario: Moving from Vercel to Self-Hosted

1. **Keep domain DNS flexible:**
   - Use CNAME record: `portal → your-app.vercel.app`
   - Or: Keep A record changeable

2. **Export data:**
   - SQLite: Copy `data/portal.db`
   - Supabase: `pg_dump` backup
   - JSON: Copy `data/` folder

3. **Update .env:**
   - Change DATABASE_URL
   - Change PORTAL_BASE_URL if needed
   - Adjust any host-specific configs

4. **Update DNS:**
   - Change nameservers or CNAME
   - Point domain to new host

5. **Test:**
   - Wait for DNS propagation (minutes to hours)
   - Test at new domain
   - Verify data carried over

6. **Cancel old hosting:**
   - Vercel: Remove project or let free tier continue
   - Self-hosted: Just stop the server

---

## Step 7: Minimal Maintenance Checklist

**Monthly (10 minutes):**
- [ ] Check domain renewal status (Namecheap/Porkbun)
- [ ] Verify backup of `data/portal.db` exists
- [ ] Test: `node -e "require('./dist/index.js'); console.log('server OK')"` works
- [ ] Verify HTTPS padlock shows at `https://portal.msapakistan.org`

**Quarterly (30 minutes):**
- [ ] Test data export/import procedure
- [ ] Review and rotate JWT_SECRET if needed
- [ ] Check free tier limits haven't been exceeded
- [ ] Update any deprecated dependencies (`npm audit`)

**Annually (1 hour):**
- [ ] Evaluate if switching database types makes sense
- [ ] Renew domain registration
- [ ] Test full backup/restore procedure
- [ ] Review all .env values, update if stale

---

## 🎯 Expected Outcome

**After following this plan:**

✅ Portal runs on just `portal.msapakistan.org` domain  
✅ No hosting provider lock-in (can switch freely)  
✅ Data persists via SQLite backups (single file)  
✅ Free email via log mode (no SMTP needed)  
✅ JWT sessions stable (same secret forever)  
✅ Can switch hosting providers with data migration  
✅ Cost: ~$8/yr for domain only (or free with some registrars)  
✅ Beta testing: Fully functional with zero ongoing costs  

---

## 🚀 Immediate Action Items

**Today (1 hour):**
1. [ ] Choose database: **SQLite recommended** → `npm install better-sqlite3`
2. [ ] Update `.env` with template above
3. [ ] Update `server/_core/index.ts` port handling
4. [ ] Update `vite.config.ts` port handling
5. [ ] Run `npm run build` locally
6. [ ] Test locally: `PORT=3000 node dist/index.js`
7. [ ] Verify `https://portal.msapakistan.org` would work (conceptually)

**This Week:**
8. [ ] Set up `data/` folder structure
9. [ ] Test backup procedure (copy db file)
10. [ ] Verify all 1234 tests still pass
11. [ ] Create first beta tester account (manually in DB)

**Next Week:**
12. [ ] Deploy to chosen free hosting (Vercel/self-hosted)
13. [ ] Configure domain DNS pointing
14. [ ] Test full beta scenario end-to-end
15. [ ] Document backup procedure for yourself

---

## 🆘 Troubleshooting Common Issues

**"Port already in use" error:**
- Change `PORT` env variable: `PORT=3001 node dist/index.js`
- Or: `strictPort: false` in vite.config.ts

**"Database file locked" (SQLite):**
- Ensure only one process writes at a time
- For beta with few users, usually OK
- Consider `mode: memory` in better-sqlite3 if issues

**"HTTPS not working":**
- Ensure domain DNS fully propagates (24-48hrs max, usually hours)
- Let's Encrypt needs domain fully propagated
- Vercel/Netlify auto-HTTPS usually works instantly

**"Tests failing after .env changes":**
- Run: `npx tsc --noEmit` to check TypeScript
- Run: `npm test` to verify nothing broke
- Ensure all required env vars are set before testing

**"Can't migrate data to new DB type":**
- For SQLite→Postgres: Use `pg_dump` + `psql` with SQL dump
- For SQLite→JSON: Export SQLite data, import to JSON structures
- Always keep SQLite backup file until fully migrated

---

## 📎 Quick Reference Cheat Sheet

```bash
# Install SQLite
npm install better-sqlite3

# Create data folder (or app creates it)
mkdir data

# Build
npm run build

# Start locally
PORT=3000 node dist/index.js

# Test locally
open http://localhost:3000

# Backup DB (copy file)
cp data/portal.db /path/to/backup/location/

# Restore DB (copy file to new location)
cp /path/to/backup/location/data/portal.db data/portal.db

# Deploy to Vercel
vercel --prod

# Or self-host
node dist/index.js  # Uses .env defaults
```

---

**Final Thought:** This plan costs ~$8/year (domain registration) and gives you a portal that runs forever, on any host, with any domain. The code fixes we already made (role checks, etc.) are preserved and work with this setup. The portal is now truly yours, not Hostinger's.