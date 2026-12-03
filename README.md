# FixMate - Smart Device & Home Appliance Repair Service Platform

## Overview

FixMate is a full-stack repair service platform that connects customers with verified technicians for smartphone, laptop, and home appliance repairs. Customers can browse approved services, request a repair, track its status, and pay online after the work is completed. Technicians manage listings and bookings, while administrators approve services, manage user roles, and monitor revenue.

## Live Deployment

| Service | URL |
| --- | --- |
| Frontend (Next.js) | https://fixmate-client-murex-gamma.vercel.app |
| Backend API (Express) | https://fixmate-server-self-ten.vercel.app |
| Payment success redirect | `https://fixmate-client-murex-gamma.vercel.app/payment/success?session_id=...` |
| Payment cancel redirect | `https://fixmate-client-murex-gamma.vercel.app/payment/cancel` |

## Architecture

### Frontend (Port 3000)
- **Framework**: Next.js 16.4.6 with App Router
- **Language**: TypeScript
- **Styling**: Tailwind CSS v4, shadcn/ui
- **Authentication**: Better Auth client with MongoDB-backed sessions
- **Image Upload**: ImgBB (profile and service photos)
- **Payments**: Stripe Checkout with server-side verification
- **Notifications**: react-toastify
- **Data fetching**: Next.js route handlers proxy `/api/*` to the Express backend; dashboard pages use server components with `serverApi`

### Backend (Port 5000)
- **Framework**: Express.js v5
- **Database**: MongoDB Atlas with the native driver
- **Authentication**: Better Auth + MongoDB adapter (`@better-auth/mongo-adapter`)
- **Payments**: Stripe with idempotent checkout sessions and webhook verification
- **Image Upload**: ImgBB uploads, with Cloudinary retained as a fallback when `IMGBB_API_KEY` is not configured
- **Deployment**: Vercel serverless (`vercel.json` entry)

### Database Collections

1. **`user`** (Better Auth) extended with:
   - `role`: `customer` | `technician` | `admin` (default `customer`)
   - `phone`, `area`, `bio`, `image`
   - Public sign-up can only create `customer` or `technician`; admins are promoted by an existing admin or through the seed script.

2. **`services`** - Service catalogue:
   - `title`, `category`, `description`, `shortDescription`, `image`, `basePrice`
   - `estimatedDuration`, `serviceMode` (`Home Visit` | `Shop Drop-off`)
   - `serviceArea`, `technicianName`, `technicianEmail`, `technicianId`
   - `approvalStatus` (`pending` | `approved` | `rejected`, default `pending`)
   - `isAvailable` (boolean, default `true`)
   - Editing a listing resets `approvalStatus` to `pending`.
   - API responses include the legacy aliases `price`, `status`, `available`, and `publishedAt`.

3. **`bookings`** - Repair bookings:
   - `serviceId`, `serviceTitle`, `serviceImage`, `category`, `basePrice`
   - `technicianName`, `technicianEmail`, `customerName`, `customerEmail`, `customerPhone`
   - `address`, `preferredDate`, `problemDescription`
   - `status`: `requested` | `accepted` | `rejected` | `in-progress` | `completed` | `cancelled`
   - `finalAmount`, `paymentStatus`: `unpaid` | `paid`
   - `statusHistory`: `{ status, changedAt }`

4. **`payments`** - Stripe payment records:
   - `bookingId`, `serviceTitle`, `customerName`, `customerEmail`
   - `technicianName`, `technicianEmail`, `amount`, `currency`
   - `transactionId`, `paymentIntentId`, `stripeSessionId`
   - `paymentStatus` (`paid`, `pending`, `failed`, `expired`), `status`, `paidAt`

5. **Better Auth collections** (`session`, `account`, `verification`) - Managed by Better Auth.

## API Endpoints

All backend routes are prefixed with `/api`. The Next.js client exposes matching `/api/*` route handlers that proxy to the backend and forward cookies.

### Public
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/services` | Approved + available services with search, filters, sorting, and pagination |
| `GET` | `/api/services/:id` | Single approved service |
| `GET` | `/api/health` | Health check |

`GET /api/services` query parameters: `search`, `category`, `serviceMode`, `serviceArea`, `sort` (`newest`, `oldest`, `price-asc`, `price-desc`), `page`, `limit`.

### Customer (`verifyToken` + customer role)
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/bookings` | Create a booking |
| `GET` | `/api/bookings/my?status=` | Customer's bookings, optional status filter |
| `POST` | `/api/payments/create-checkout-session` | Create a Stripe Checkout session |
| `GET` | `/api/payments/verify?session_id=...` | Verify a completed payment |
| `GET` | `/api/payments/history` | Payment history |
| `GET`/`PATCH` | `/api/users/profile` | Read/update name, phone, area, bio, photo |

### Technician (`verifyToken` + technician role)
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/technician/services` | Own service listings, including pending/rejected |
| `POST` | `/api/services` | Create a service (starts pending) |
| `PATCH` | `/api/services/:id` | Edit a service (resets approval to pending) |
| `DELETE` | `/api/services/:id` | Delete a service |
| `PATCH` | `/api/services/:id/availability` | Toggle availability |
| `GET` | `/api/bookings/technician?status=` | Assigned bookings |
| `PATCH` | `/api/bookings/:id/status` | Accept, reject, start, or complete a booking |

### Admin (`verifyToken` + admin role)
| Method | Endpoint | Description |
| --- | --- | --- |
| `GET` | `/api/admin/stats` | Users, services, bookings, payments, revenue |
| `GET` | `/api/admin/services?status=` | All services with approval status filter |
| `PATCH` | `/api/admin/services/:id/approval` | Approve or reject a service |
| `GET` | `/api/admin/users` | List all accounts |
| `PATCH` | `/api/admin/users/:id/role` | Change a role (cannot change own role) |
| `GET` | `/api/admin/bookings?status=` | All bookings with status filter |
| `GET` | `/api/admin/payments` | All transactions |
| `GET` | `/api/admin/transactions` | Alias for payments |

### Uploads
| Method | Endpoint | Description |
| --- | --- | --- |
| `POST` | `/api/upload/profile-image` | Multipart image upload through ImgBB (max 2MB) |

## Key Features

### Authentication & Roles
- Email/password sign-up and sign-in through Better Auth.
- Password policy: at least 6 characters, including an uppercase and a lowercase letter. Errors are shown directly under the field.
- Public registration is sanitized so only `customer` and `technician` roles can be created.
- Admins can promote or demote users between `customer`, `technician`, and `admin`, but the API rejects changing the signed-in admin's own role.
- Sessions survive a page reload; private routes do not bounce signed-in users back to sign-in.

### Public Site
- Home page shows the six latest approved + available services.
- A four-step "how it works" section explains the booking flow.
- Category cards are clickable and link to filtered service results.
- Featured cards show the image, title, category, service mode, price, technician, and a **View Details** action.
- Services page supports server-side search, category/mode/area filters, sorting, and pagination. State is stored in the URL, for example `/services?category=AC&sort=price-asc&page=2`.
- Every service card shows its service area.
- Footer includes X (Twitter), Instagram, LinkedIn, Facebook, and GitHub links.

### Customer
- Dashboard with statistic cards, a booking-status chart, profile card, quick links, and recent activity.
- Bookings list with status filters: Requested, Accepted, In Progress, Completed, Rejected, Cancelled.
- **Cancel** is available only while a booking is `requested`.
- **Pay Now** is available when a booking is `completed` and unpaid.
- Paid bookings display a **Paid** badge; cancelled and rejected bookings stay visible.
- Payment redirects go through `/payment/success?session_id=...` and `/payment/cancel`.

### Technician
- Dashboard with job statistics, listing-approval chart, and profile card.
- Full service CRUD from **My Services**: create, edit, delete (with confirmation), availability toggle, and preview.
- Editing a service resets its approval status to `pending`.
- Request board with **Accept**, **Reject**, **Start**, and **Complete** actions.
- Completing a job opens a final-amount modal, and the amount must be greater than zero.

### Admin
- Dashboard with user/service/booking/payment statistics, charts, revenue card, and profile section.
- Service approval page with Pending/Approved/Rejected filters and approve/reject actions.
- Booking management with status filters, read-only for status changes.
- Transactions page showing every payment plus total revenue.
- User manager with profile photos, role filters, and role changes. The current admin's own role is protected.

### Status Badge Colors
| Status | Color |
| --- | --- |
| Requested | Blue |
| Accepted | Indigo |
| In Progress | Amber |
| Completed | Green |
| Rejected | Red |
| Cancelled | Gray |

### Booking Status Lifecycle
```
requested -> accepted -> in-progress -> completed -> paid
requested -> rejected   (technician, final)
requested -> cancelled  (customer, final)
```

### Server-Side Search, Filter & Sort
- Search matches title, category, and service area.
- Filters: category, service mode, service area.
- Sorting: newest, oldest, price ascending, price descending.
- Pagination metadata is returned by the API, and the current page is preserved in the URL.

### Stripe Payment Flow
1. Customer clicks **Pay Now** on a completed, unpaid booking.
2. `POST /api/payments/create-checkout-session` validates ownership and creates an idempotent Checkout session.
3. Stripe redirects back to `/payment/success?session_id=...`.
4. The success page calls `GET /api/payments/verify?session_id=...`.
5. The backend marks the booking and payment as `paid` exactly once and stores `transactionId`, `paymentIntentId`, and `stripeSessionId`.
6. `/payment/cancel` performs no database writes and returns the customer to their bookings.

## Required Routes

- `/`, `/services`, `/services/[id]`, `/about`
- `/sign-up`, `/sign-in`
- `/payment/success`, `/payment/cancel`
- `/dashboard/customer`, `/dashboard/customer/bookings`, `/dashboard/customer/payments`
- `/dashboard/technician`, `/dashboard/technician/add-service`, `/dashboard/technician/my-services`, `/dashboard/technician/requests`
- `/dashboard/admin`, `/dashboard/admin/users`, `/dashboard/admin/services`, `/dashboard/admin/bookings`, `/dashboard/admin/transactions`
- `/dashboard/profile`
- `loading.tsx`, `error.tsx`, `not-found.tsx`

## Test Credentials

All demo accounts are real Better Auth email/password accounts created by `seed.js`.

### Admin
- **Email**: `admin@fixmate.com`
- **Password**: `Admin123`
- **Role**: admin

### Technicians
| Account | Email | Password |
| --- | --- | --- |
| Rahim Ahmed | `tech1@fixmate.com` | `Tech1234` |
| Karim Islam | `tech2@fixmate.com` | `Tech1234` |

### Customers
| Account | Email | Password |
| --- | --- | --- |
| Alamin Hasan | `customer1@fixmate.com` | `Customer123` |
| Sadia Akter | `customer2@fixmate.com` | `Customer123` |
| Munir Hossain | `customer3@fixmate.com` | `Customer123` |

## Setup & Installation

### Prerequisites
- Node.js >= 18
- MongoDB Atlas account (or local MongoDB)
- Stripe account (test mode)
- Better Auth secret (32+ characters)
- ImgBB API key for image uploads

### Environment Variables

**Server (`fixmate-server/.env`):**
```env
MONGODB_URI=mongodb+srv://...
BETTER_AUTH_SECRET=your-32-character-secret
BETTER_AUTH_URL=http://localhost:5000
CLIENT_URL=http://localhost:3000
PORT=5000
NODE_ENV=development

# ImgBB (required for live image uploads)
IMGBB_API_KEY=your-imgbb-api-key

# Stripe (test mode)
STRIPE_SECRET_KEY=sk_test_...
STRIPE_PUBLISHABLE_KEY=pk_test_...
STRIPE_WEBHOOK_SECRET=whsec_...
STRIPE_CURRENCY=usd

# Cloudinary fallback (only used when IMGBB_API_KEY is absent)
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...
```

On Vercel, set `BETTER_AUTH_URL` to the deployed backend URL, `CLIENT_URL` to the deployed frontend URL, and add the frontend origin to the trusted origins list.

**Client (`fixmate-client/.env`):**
```env
FIXMATE_API_URL=http://localhost:5000
NEXT_PUBLIC_APP_URL=http://localhost:3000
NEXT_PUBLIC_BASE_URL=http://localhost:3000
```

On Vercel, set `FIXMATE_API_URL` to the deployed backend URL (for example `https://fixmate-server-self-ten.vercel.app`) and `NEXT_PUBLIC_APP_URL` to the deployed frontend URL.

### Installation

```bash
# Backend
cd fixmate-server
npm install
npm run dev

# Frontend
cd fixmate-client
npm install
npm run dev
```

### Seed Script

The seed script creates real Better Auth credential accounts, then promotes roles and inserts demo data.

```bash
cd fixmate-server
node seed.js
```

It creates or updates:
- 1 admin account
- 2 technician accounts
- 3 customer accounts
- 14 services across 7 categories (12 approved, 2 pending for the admin approval demo)
- Bookings in all six statuses, including one paid and one completed-unpaid booking for the Pay Now flow
- A successful sample payment so the admin revenue and transactions pages are populated

Re-running the script is idempotent and resets the documented demo passwords.

## Deployment

### Backend (Vercel)
```bash
cd fixmate-server
npx vercel --prod --scope najmul6
```
Set all server environment variables in the Vercel dashboard before deploying.

### Frontend (Vercel)
```bash
cd fixmate-client
npx vercel --prod --scope najmul6
```
Set `FIXMATE_API_URL` and `NEXT_PUBLIC_APP_URL` in the Vercel dashboard.

## npm Packages

### Server Dependencies
| Package | Version | Purpose |
| --- | --- | --- |
| express | ^5.3.0 | Web framework |
| better-auth | ^1.7.25 | Authentication |
| @better-auth/mongo-adapter | ^1.7.25 | MongoDB adapter |
| mongodb | ^7.9.0 | MongoDB driver |
| stripe | ^23.2.0 | Payment processing |
| jose | ^6.2.18 | JWT verification |
| cloudinary | ^2.11.0 | Image upload fallback |
| multer | ^2.5.0 | Multipart uploads |
| cors | ^2.8.6 | CORS middleware |
| dotenv | ^18.0.10 | Environment variables |

### Client Dependencies
| Package | Version | Purpose |
| --- | --- | --- |
| next | 16.4.6 | React framework |
| react | 19.3.0 | UI library |
| react-dom | 19.3.0 | DOM rendering |
| tailwindcss | ^4.3.3 | Styling |
| shadcn/ui | ^0.3.1 | UI components |
| better-auth | ^1.7.25 | Auth client |
| react-toastify | ^11.2.0 | Notifications |
| lucide-react | ^1.74.0 | Icons |
| typescript | ^5 | Type safety |

## License

MIT License - feel free to use and modify for your own projects.
