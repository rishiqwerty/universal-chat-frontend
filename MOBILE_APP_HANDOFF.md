# NeurArch Mobile App Technical Handoff Guide (Flutter Target)

> **Document Type:** Production Engineering Technical Handoff  
> **Source Repository:** `universal-chat-frontend` (React 18 + Vite + TypeScript)  
> **Target Framework:** Flutter (iOS & Android)  
> **Backend Integration:** NeurArch FastAPI/Python Backend (`/api/v1`)  
> **Date of Analysis:** September 2026  

---

## Table of Contents
1. [Product Overview](#1-product-overview)
2. [Frontend Architecture](#2-frontend-architecture)
3. [Complete API Inventory](#3-complete-api-inventory)
4. [Authentication Flow](#4-authentication-flow)
5. [Image Generation Flow](#5-image-generation-flow)
6. [Image Editing](#6-image-editing)
7. [Video](#7-video)
8. [Preset System](#8-preset-system)
9. [Credits](#9-credits)
10. [Payments](#10-payments)
11. [Media & Storage](#11-media--storage)
12. [Library / History](#12-library--history)
13. [UI / Design System](#13-ui--design-system)
14. [User Flows](#14-user-flows)
15. [Mobile Compatibility](#15-mobile-compatibility)
16. [Backend Dependency Map](#16-backend-dependency-map)
17. [Mobile API Readiness](#17-mobile-api-readiness)
18. [Known Gaps](#18-known-gaps)
19. [Recommended Flutter Integration](#19-recommended-flutter-integration)
20. [Important Implementation Notes (MOBILE IMPLEMENTATION NOTES)](#20-important-implementation-notes)

---

## 1. Product Overview

NeurArch (Neural Architect) is a cyber-aesthetic, high-performance generative AI workspace combining multi-provider conversational AI, generative image synthesis, generative video synthesis, interactive image transformations (outpainting, background removal, upscaling, remixing), user credit refueling, and MCP (Model Context Protocol) tool execution.

### 1.1. Main Features
- **Conversational AI Engine (`Chat.tsx`, `ChatWindow.tsx`):** Multi-turn chat across multiple AI frontier and open-source models (OpenAI, Anthropic Claude, Google Gemini, DeepSeek, OpenRouter, Groq, Mistral). Real-time Server-Sent Events (SSE) streaming with cancellation and mid-stream inline media marker extraction.
- **Temporary / Incognito Guest Mode (`Chat.tsx`):** Unauthenticated users can test the platform in ephemeral chat mode without persistent storage.
- **Image Synthesis Studio (`ImageStudio.tsx`):** Generative text-to-image synthesis supporting custom prompt composition, aspect ratios, model selection, single reference image conditioning, and dual reference images (for virtual try-on and identity preservation).
- **Video Synthesis Studio (`ImageStudio.tsx`):** Generative text-to-video and image-to-video synthesis with custom duration options (5s, 10s) and dynamic credit pricing.
- **AI Image Editing & Transformation Suite (`ImageEditMenu.tsx`, `ImageExpandModal.tsx`):**
  - *Expand Canvas (Outpaint):* Extend canvas borders and scene environment up to 2.0x without cropping the original subject.
  - *Remove Background (Cutout):* Foreground subject isolation with transparent studio backdrop.
  - *AI Upscale & Enhance:* 4K super-resolution detail enhancement.
  - *Remix with Prompt:* Re-synthesis conditioned on source image with prompt modifications.
- **Curated Preset Libraries (`ImageStudio.tsx`):** Pre-configured neural weights and prompt matrices across Architecture, Portrait, Abstract, Landscape, UI Components, Industrial, and Texture, including virtual try-on dual-slot presets.
- **Creation Credit System (`Topbar.tsx`, `TopupModal.tsx`):** Pay-as-you-go credit system where generations consume credits (e.g. 5 credits per instant image, 10 credits per video) or run on a free background queue.
- **Payments & Billing (`TopupModal.tsx`):** Integration with Razorpay for on-demand credit purchases across tiered credit packs.
- **Generation Library / Gallery (`Library.tsx`):** Grid and slider galleries of completed generations with full-text search, filtering by aspect ratio and provider, prompt inspection, lightbox previews, and direct social sharing.
- **Bring Your Own Key (BYOK) (`Settings.tsx`):** Users can supply personal API keys for OpenAI, Anthropic, Gemini, DeepSeek, and OpenRouter for zero platform credit surcharges.
- **Model Context Protocol (MCP) Integration (`Settings.tsx`):** Configuration and testing sandbox for external MCP SSE tools.
- **Interactive Code Runner Sandbox (`CodeRunnerModal.tsx`, `codeDetector.ts`):** In-browser execution of HTML, JS, CSS, and Python via client-side Pyodide WebAssembly.

---

## 2. Frontend Architecture

### 2.1. Framework & Dependencies
- **Core Framework:** React 18 (`react: ^18.3.1`, `react-dom: ^18.3.1`)
- **Language:** TypeScript 5.6 (`typescript: ~5.6.2`)
- **Bundler / Dev Server:** Vite 5 (`vite: ^5.4.11`, `@vitejs/plugin-react: ^4.3.4`)
- **Styling:** Tailwind CSS 3.4 (`tailwindcss: ^3.4.15`, `postcss: ^8.4.49`, `autoprefixer: ^10.4.20`) with custom dark cyberpunk CSS variables in `src/styles/globals.css`.
- **Animations:** Framer Motion (`framer-motion: ^12.38.0`)
- **HTTP Client:** Axios (`axios: ^1.7.9`) with custom `fetch` reader for SSE streams
- **Routing:** React Router v6 (`react-router-dom: ^6.28.0`)
- **Markdown & Syntax Highlighting:** `react-markdown: ^10.1.0`, `remark-gfm: ^4.0.1`, `rehype-highlight: ^7.0.2`, `highlight.js: ^11.11.1`
- **Payments:** Razorpay Checkout JS SDK (asynchronously loaded via `<script src="https://checkout.razorpay.com/v1/checkout.js">`)
- **Authentication SDK:** Google Identity Services (`https://accounts.google.com/gsi/client`)

### 2.2. Directory Structure
```
universal-chat-frontend/
├── index.html                   # HTML entry point, fonts (Inter, Space Grotesk), meta SEO
├── tailwind.config.js           # Theme tokens, font families, custom animations
├── src/
│   ├── main.tsx                 # Application bootstrap with AuthProvider & BrowserRouter
│   ├── App.tsx                  # Top-level routing, ProtectedRoute, GuestRoute, keep-alive
│   ├── config.ts                # Configuration getters & feature flags from Vite env
│   ├── api/
│   │   └── api.ts               # Complete Axios API client, SSE streaming, payment functions
│   ├── context/
│   │   └── AuthContext.tsx      # Auth state, session storage, OAuth listener, profile sync
│   ├── hooks/
│   │   ├── useDocumentSEO.ts    # Title and meta description tag updater
│   │   ├── useSilentKeepAlive.ts# Background health ping to wake sleeping GCP containers
│   │   └── useTheme.ts          # Accent color manager (Neural Lime, Cyber Pink, etc.)
│   ├── utils/
│   │   ├── modelUtils.ts        # Model classification (Free vs Pro/Frontier), name normalization
│   │   └── codeDetector.ts      # HTML/JS/CSS detector & Pyodide Python runner builder
│   ├── components/
│   │   ├── Topbar.tsx           # Credits fuel gauge, chat options (•••), user menu, Join pill
│   │   ├── Sidebar.tsx          # Navigation drawer (Chats, Studio, Library, Settings)
│   │   ├── ChatWindow.tsx       # Message feed with auto-scroll & visual viewport pinning
│   │   ├── MessageBubble.tsx    # Markdown rendering, code execution blocks, copy, delete
│   │   ├── MessageInput.tsx     # Adaptive text input, model picker popover, prompt suggestions
│   │   ├── TopupModal.tsx       # Credit package purchase modal with Razorpay checkout
│   │   ├── PremiumModelModal.tsx# BYOK unlock dialog for locked/frontier models
│   │   ├── GoogleAuthButton.tsx # Google OAuth button with One Tap & redirect support
│   │   ├── OtpInput.tsx         # 6-digit passcode input with clipboard paste support
│   │   ├── SignupForm.tsx       # Password and OTP registration form
│   │   ├── ImageLightbox.tsx    # Fullscreen image/video viewer with download & edit links
│   │   ├── ImageEditMenu.tsx    # Transformation tool selector (Expand, Cutout, Upscale, Remix)
│   │   ├── ImageExpandModal.tsx # Interactive canvas outpainting modal with scale slider
│   │   ├── SocialShareModal.tsx # Native/web share modal (WhatsApp, Instagram, X, clipboard)
│   │   ├── BeforeAfterSlider.tsx# Interactive slider comparing before/after preset images
│   │   ├── CodeRunnerModal.tsx  # Iframe sandbox & Python console execution modal
│   │   ├── ConfirmModal.tsx     # Universal confirmation modal (Logout, Delete, Archive)
│   │   ├── HelpModal.tsx        # In-app help, documentation, and support dialog
│   │   ├── WelcomeScreen.tsx    # Empty chat welcome screen with prompt shortcuts
│   │   └── PageTransition.tsx   # Framer motion route transition wrapper
│   └── pages/
│       ├── Chat.tsx             # Main conversational AI interface
│       ├── ImageStudio.tsx      # Generative image & video workspace
│       ├── Library.tsx          # User-generated image library with search/filters
│       ├── Settings.tsx         # User profile, BYOK API keys, and MCP tools
│       ├── Login.tsx            # Standalone authentication page
│       ├── Signup.tsx           # Standalone registration page
│       ├── Documentation.tsx    # Dynamic markdown documentation reader
│       └── Legal.tsx            # Terms, Privacy, Refund, Pricing, Delivery policies
```

### 2.3. Routing Architecture
Defined in `src/App.tsx`:
- `/` or `/chat`: Public/Guest accessible. Shows Chat page. Authenticated users see saved chats; unauthenticated users operate in Incognito / Temp Mode.
- `/login`: Wrapped in `GuestRoute` (redirects authenticated users to `/`).
- `/signup`: Standalone registration page.
- `/studio`: Wrapped in `ProtectedRoute` (redirects unauthenticated users to `/login`).
- `/library` & `/gallery`: Wrapped in `ProtectedRoute` (Gallery redirects to `/library`).
- `/settings`: Wrapped in `ProtectedRoute`.
- `/docs` & `/docs/:slug`: Public documentation viewer.
- `/terms`, `/privacy`, `/refunds`, `/pricing`, `/delivery`, `/contact`, `/legal`, `/legal/:slug`: Public legal & policy pages.

### 2.4. State Management
1. **Global Auth State (`AuthContext.tsx`):**
   - Holds `isAuthenticated` (boolean), `user` (`UserProfile | null`), `loadingUser` (boolean), and `isAuthenticating` (boolean).
   - Persists JWT `access_token` and serialized `user_profile` in `localStorage`.
2. **DOM Event Bus:**
   - The web app uses custom window events to coordinate cross-component state without a heavyweight Redux store:
     - `balance-update`: Triggers credit re-fetching in Topbar, ImageStudio, and Settings.
     - `app:user-logged-out`: Clears galleries, chat state, and lightbox views.
     - `chat:reset`: Resets active chat conversation state.
     - `app:force-logout`: Fired by Axios interceptor on 401/403.
3. **Local Component State:** Standard React `useState`, `useRef`, and `useCallback` inside views (`Chat.tsx`, `ImageStudio.tsx`, `Library.tsx`).

### 2.5. Configuration & Environment Variables
Defined in `src/config.ts`:
- `VITE_API_BASE_URL`: Base API origin (e.g. `http://localhost:8000`). Axios appends `/api/v1` automatically.
- `VITE_STUDIO_POLLING_INTERVAL_SECONDS`: Studio status polling interval (default: `3` seconds).
- `VITE_BALANCE_CHECK_INTERVAL_SECONDS`: User credit balance polling interval (default: `30` seconds).
- `VITE_GOOGLE_CLIENT_ID`: Google OAuth 2.0 Web Client ID.
- `VITE_ENABLE_EMAIL_SIGNIN`: Boolean flag (default `true`).
- `VITE_ENABLE_EMAIL_SIGNUP`: Boolean flag (default `true`).
- `VITE_ENABLE_EMAIL_OTP`: Boolean flag (default `true`).
- `VITE_ENABLE_EMAIL_PASSWORD`: Boolean flag (default `true`).
- `VITE_RAZORPAY_KEY_ID`: Razorpay Public Key ID (e.g. `rzp_test_...`).

### 2.6. Error Handling & Network Resilience
1. **Cold Start & Transient Gateway Retry (`api.ts` lines 21–52):**
   - The Axios response interceptor detects cold-start and network disconnect errors (`ECONNABORTED`, `ERR_NETWORK`, status codes `502, 503, 504, 520, 521, 522, 524`).
   - Automatically performs up to **3 retries with exponential backoff** (`1.2s`, `2.5s`, `4.5s`).
2. **Streaming Cold-Start Retry (`fetchWithStreamRetry` lines 58–95):**
   - Performs exponential backoff retry for SSE streams before chunks begin (`1.5s`, `3.0s`, `5.0s`).
3. **Session Expiry:**
   - 401 Unauthorized or 403 Forbidden responses trigger `forceLogout()`, clearing credentials and redirecting to `/login`.

---

## 3. Complete API Inventory

All API calls are prefixed with `${API_BASE_URL}/api/v1`.

### 3.1. Authentication

#### 1. Register Account
- **HTTP Method:** `POST`
- **Endpoint:** `/auth/register`
- **Purpose:** Create new email/password account
- **Authentication:** None (Public)
- **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "password": "SecretPassword123"
  }
  ```
- **Query Parameters:** None
- **Response Structure:** `200 OK` or `201 Created` with empty body or user details
- **Error Behavior:** `400 Bad Request` if email exists or password invalid (`detail` string)
- **Frontend Caller:** `signupAccount()` in `src/api/api.ts` (invoked by `SignupForm.tsx`)
- **Execution:** Synchronous

#### 2. Password Login
- **HTTP Method:** `POST`
- **Endpoint:** `/auth/login`
- **Purpose:** Authenticate existing user via email/password
- **Authentication:** None (Public)
- **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "password": "SecretPassword123"
  }
  ```
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer"
  }
  ```
- **Error Behavior:** `401 Unauthorized` on bad credentials
- **Frontend Caller:** `loginAccount()` in `src/api/api.ts` (invoked by `Login.tsx`)
- **Execution:** Synchronous

#### 3. Google OAuth Login
- **HTTP Method:** `POST`
- **Endpoint:** `/auth/google`
- **Purpose:** Exchange Google OAuth OpenID ID Token for JWT session
- **Authentication:** None (Public)
- **Request Body:**
  ```json
  {
    "credential": "GOOGLE_ID_TOKEN_STRING"
  }
  ```
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "access_token": "eyJhbGciOi...",
    "token_type": "bearer"
  }
  ```
- **Error Behavior:** `400 Bad Request` or `401 Unauthorized` on invalid Google token
- **Frontend Caller:** `googleLoginAccount()` in `src/api/api.ts` (invoked by `GoogleAuthButton.tsx`, `Login.tsx`, `AuthContext.tsx`)
- **Execution:** Synchronous

#### 4. Request Email OTP
- **HTTP Method:** `POST`
- **Endpoint:** `/auth/request-otp`
- **Purpose:** Dispatch 6-digit verification code to email
- **Authentication:** None (Public)
- **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "purpose": "login" // or "register"
  }
  ```
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "message": "A 6-digit access code was dispatched to user@example.com",
    "email": "user@example.com"
  }
  ```
- **Error Behavior:** `400 Bad Request` on invalid email or rate limit
- **Frontend Caller:** `requestOtpApi()` in `src/api/api.ts` (invoked by `Login.tsx`, `SignupForm.tsx`)
- **Execution:** Synchronous

#### 5. Verify Email OTP
- **HTTP Method:** `POST`
- **Endpoint:** `/auth/verify-otp`
- **Purpose:** Verify 6-digit code and obtain JWT
- **Authentication:** None (Public)
- **Request Body:**
  ```json
  {
    "email": "user@example.com",
    "code": "123456"
  }
  ```
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "access_token": "eyJhbGciOi..."
  }
  ```
- **Error Behavior:** `400 Bad Request` on expired or incorrect code
- **Frontend Caller:** `verifyOtpApi()` in `src/api/api.ts` (invoked by `Login.tsx`, `SignupForm.tsx`)
- **Execution:** Synchronous

---

### 3.2. Users

#### 6. Get Current User Profile
- **HTTP Method:** `GET`
- **Endpoint:** `/auth/users/me` (Fallbacks: `/auth/profile`, `/auth/me`)
- **Purpose:** Retrieve user metadata, balance, avatar, and settings
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "id": "usr_9981293812",
    "email": "user@example.com",
    "full_name": "Jane Doe",
    "avatar_url": "https://.../avatar.png",
    "bio": "AI Designer",
    "preferences": {},
    "credits": 150,
    "is_active": true,
    "created_at": "2026-01-10T12:00:00Z",
    "updated_at": "2026-03-01T15:30:00Z"
  }
  ```
- **Error Behavior:** `401 Unauthorized` if token expired
- **Frontend Caller:** `getUserProfile()` in `src/api/api.ts` (invoked by `AuthContext.tsx`)
- **Execution:** Synchronous

#### 7. Update User Profile
- **HTTP Method:** `PUT`
- **Endpoint:** `/auth/profile` (Fallbacks: `PATCH /auth/users/me`, `PUT /auth/me`)
- **Purpose:** Update full name, bio, avatar, or preferences
- **Authentication:** Bearer token required
- **Request Body:**
  ```json
  {
    "full_name": "Jane Doe",
    "avatar_url": "https://.../new_avatar.png",
    "bio": "Updated bio",
    "preferences": {}
  }
  ```
- **Query Parameters:** None
- **Response Structure:** Same as `UserProfile`
- **Error Behavior:** `400 Bad Request` or `401 Unauthorized`
- **Frontend Caller:** `updateUserProfile()` in `src/api/api.ts` (invoked by `Settings.tsx`)
- **Execution:** Synchronous

#### 8. Upload User Avatar
- **HTTP Method:** `POST`
- **Endpoint:** `/auth/avatar`
- **Purpose:** Upload user avatar image file
- **Authentication:** Bearer token required
- **Request Body:** Multipart `FormData` with field `file` (binary)
- **Query Parameters:** None
- **Response Structure:** Same as `UserProfile`
- **Error Behavior:** `400 Bad Request` on unsupported image format or oversized file
- **Frontend Caller:** `uploadUserAvatar()` in `src/api/api.ts` (invoked by `Settings.tsx`)
- **Execution:** Synchronous

---

### 3.3. Credits

#### 9. Get Credit Balance
- **HTTP Method:** `GET`
- **Endpoint:** `/credits/balance`
- **Purpose:** Fetch current credit balance
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "balance": 150
  }
  ```
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getCreditBalance()` in `src/api/api.ts` (invoked by `Topbar.tsx`)
- **Execution:** Synchronous

#### 10. Get Credit Plans
- **HTTP Method:** `GET`
- **Endpoint:** `/credits/plans`
- **Purpose:** List available credit top-up packages
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  [
    {
      "id": "plan_starter",
      "amount": 100,
      "price": 199.00,
      "currency": "INR",
      "label": "Starter Pack",
      "description": "100 Credits for 20 Image Generations"
    }
  ]
  ```
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `fetchCreditPlans()` in `src/api/api.ts` (invoked by `TopupModal.tsx`)
- **Execution:** Synchronous

#### 11. Get Credit Transactions History
- **HTTP Method:** `GET`
- **Endpoint:** `/credits/transactions`
- **Purpose:** Audit log of credit additions and deductions
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  [
    {
      "id": "tx_12345",
      "amount": -5,
      "type": "usage",
      "description": "Image Studio Generation",
      "created_at": "2026-08-20T10:00:00Z"
    }
  ]
  ```
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getCreditTransactions()` in `src/api/api.ts`
- **Execution:** Synchronous

---

### 3.4. Presets

#### 12. Get Studio Presets
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/presets`
- **Purpose:** Fetch list of image synthesis presets
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  [
    {
      "id": "preset_cyberpunk_neon",
      "title": "Cyberpunk Neon Cityscape",
      "version": "1.0",
      "category": "Architecture",
      "prompt": "Futuristic skyline with glowing holographic signs, volumetric fog...",
      "image_url": "https://.../preview.png",
      "thumbnail_url": "https://.../thumb.png",
      "before_image_url": "https://.../before.png",
      "description": "High-contrast nighttime architectural render with neon lighting",
      "requires_secondary_image": false,
      "main_image_label": "Source Photo",
      "secondary_image_label": null,
      "preset_type": "standard"
    }
  ]
  ```
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getStudioPresets()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous

---

### 3.5. Image Generation

#### 13. Get Studio Models
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/models`
- **Purpose:** Get supported generative image providers and their models
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "flux": ["flux-schnell", "flux-dev"],
    "stable diffusion": ["sd-xl-turbo", "sd-3.5"],
    "openai": ["dall-e-3"]
  }
  ```
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getStudioModels()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous

#### 14. Get Free Queue Status
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/queue-status`
- **Purpose:** Inspect weekly/daily free queue usage limits
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "used_today": 2,
    "limit": 3
  }
  ```
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getQueueStatus()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous

#### 15. Generate Studio Image
- **HTTP Method:** `POST`
- **Endpoint:** `/studio/generate`
- **Purpose:** Initiate generative image synthesis job
- **Authentication:** Bearer token required
- **Request Body:** Multipart `FormData`:
  - `prompt`: String (Text prompt)
  - `provider`: String (e.g. `flux`, `openai`, `local`)
  - `model`: String (e.g. `flux-schnell`, `system_default`)
  - `aspect_ratio`: String (`1:1`, `16:9`, `9:16`, `4:3`, `3:4`, `2:3`, `3:2`)
  - `payment_mode`: String (`credits`, `own_key`, `free_queue`)
  - `reference_image`: File / Binary (optional)
  - `secondary_image`: File / Binary (optional, for try-on/dual presets)
  - `outfit_image`: File / Binary (optional, duplicate of secondary_image)
  - `preset_id`: String (optional preset identifier)
  - `task`: String (optional: `expand`, `remove_background`, `upscale`, `remix`)
  - `edit_type`: String (optional, mirror of `task`)
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "id": "img_abc123",
    "prompt": "Futuristic skyline...",
    "image_url": null,
    "thumbnail_url": null,
    "reference_image_url": "/media/ref_xyz.png",
    "reference_image_thumbnail_url": null,
    "secondary_reference_image_url": null,
    "secondary_image_url": null,
    "secondary_reference_image_thumbnail_url": null,
    "outfit_image_url": null,
    "aspect_ratio": "16:9",
    "provider": "flux",
    "model": "flux-schnell",
    "used_credits": "true",
    "payment_mode": "credits",
    "status": "pending", // "queued" | "generating" | "completed" | "failed"
    "error_message": null,
    "created_at": "2026-08-20T10:15:00Z"
  }
  ```
- **Error Behavior:** `400 Bad Request` (Insufficient credits, invalid model, invalid image), `401 Unauthorized`, `502 Bad Gateway` (Provider error)
- **Frontend Caller:** `generateStudioImage()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Asynchronous job creation (requires polling)

#### 16. Get Image Generation Status
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/status/{imageId}`
- **Purpose:** Poll generation progress for an image
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:** Same as `GeneratedImage` (returns `status: "completed"` with `image_url` populated upon finish)
- **Error Behavior:** `404 Not Found`, `401 Unauthorized`
- **Frontend Caller:** `getImageStatus()` in `src/api/api.ts` (invoked by `ImageStudio.tsx` polling loop)
- **Execution:** Synchronous polling request

#### 17. Retry Image Generation
- **HTTP Method:** `POST`
- **Endpoint:** `/studio/retry/{imageId}`
- **Purpose:** Retry failed image generation
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:**
  - `payment_mode`: String (optional override: `credits`, `own_key`, `free_queue`)
- **Response Structure:** Updated `GeneratedImage` object with `status: "pending"`
- **Error Behavior:** `400 Bad Request`, `401 Unauthorized`
- **Frontend Caller:** `retryStudioImage()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Asynchronous job re-queued

#### 18. Get Studio Gallery
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/gallery`
- **Purpose:** Fetch historical image generations
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:**
  - `limit`: Integer (default: `50`)
  - `offset`: Integer (default: `0`)
- **Response Structure:** Array of `GeneratedImage`
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getStudioGallery()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`, `Library.tsx`)
- **Execution:** Synchronous

#### 19. Delete Studio Image
- **HTTP Method:** `DELETE`
- **Endpoint:** `/studio/{imageId}`
- **Purpose:** Permanently delete a generated image
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:** `200 OK` or `204 No Content`
- **Error Behavior:** `404 Not Found`, `401 Unauthorized`
- **Frontend Caller:** `deleteStudioImage()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`, `Library.tsx`)
- **Execution:** Synchronous

---

### 3.6. Video Generation

#### 20. Get Video Studio Models
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/video/models`
- **Purpose:** Retrieve supported video generation providers and models
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "kling": ["kling-v1", "kling-pro"],
    "runway": ["gen3-alpha"],
    "luma": ["dream-machine"]
  }
  ```
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getStudioVideoModels()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous

#### 21. Get Video Credit Cost
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/video/cost`
- **Purpose:** Calculate credit cost for video synthesis based on model and duration
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:**
  - `model`: String (e.g. `kling-v1`)
  - `provider`: String (e.g. `kling`)
  - `duration_seconds`: Integer (`5` or `10`)
- **Response Structure:**
  ```json
  {
    "credit_cost": 10
  }
  ```
- **Error Behavior:** `401 Unauthorized` (Frontend defaults to `10` credits on failure)
- **Frontend Caller:** `getVideoCost()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous

#### 22. Generate Studio Video
- **HTTP Method:** `POST`
- **Endpoint:** `/studio/video/generate`
- **Purpose:** Initiate text-to-video or image-to-video synthesis job
- **Authentication:** Bearer token required
- **Request Body:** Multipart `FormData`:
  - `prompt`: String (Scene description / animation instructions)
  - `provider`: String
  - `model`: String
  - `aspect_ratio`: String (`16:9`, `9:16`, `1:1`, `4:3`)
  - `duration_seconds`: String (`"5"` or `"10"`)
  - `payment_mode`: String (`credits`, `own_key`)
  - `reference_image`: File / Binary (optional initial starting frame for image-to-video)
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "id": "vid_998877",
    "prompt": "Cinematic camera orbiting ancient temple...",
    "video_url": null,
    "thumbnail_url": null,
    "reference_image_url": "/media/starting_frame.png",
    "reference_image_thumbnail_url": null,
    "aspect_ratio": "16:9",
    "duration_seconds": 5,
    "provider": "kling",
    "model": "kling-v1",
    "used_credits": "true",
    "payment_mode": "credits",
    "status": "pending",
    "error_message": null,
    "created_at": "2026-08-20T11:00:00Z"
  }
  ```
- **Error Behavior:** `400 Bad Request` (Insufficient balance), `401 Unauthorized`, `502 Bad Gateway`
- **Frontend Caller:** `generateStudioVideo()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Asynchronous job creation (requires polling)

#### 23. Get Video Status
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/video/status/{videoId}`
- **Purpose:** Poll generation progress for a video
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:** Same as `GeneratedVideo` (returns `status: "completed"` with `video_url` populated when finished)
- **Error Behavior:** `404 Not Found`, `401 Unauthorized`
- **Frontend Caller:** `getVideoStatus()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous polling request

#### 24. Get Studio Video Gallery
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/video/gallery`
- **Purpose:** Fetch historical generated videos
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:**
  - `limit`: Integer (default: `50`)
  - `offset`: Integer (default: `0`)
- **Response Structure:** Array of `GeneratedVideo`
- **Error Behavior:** `401 Unauthorized`
- **Frontend Caller:** `getStudioVideoGallery()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous

#### 25. Delete Studio Video
- **HTTP Method:** `DELETE`
- **Endpoint:** `/studio/video/{videoId}`
- **Purpose:** Permanently delete a generated video
- **Authentication:** Bearer token required
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:** `200 OK` or `204 No Content`
- **Error Behavior:** `404 Not Found`, `401 Unauthorized`
- **Frontend Caller:** `deleteStudioVideo()` in `src/api/api.ts` (invoked by `ImageStudio.tsx`)
- **Execution:** Synchronous

---

### 3.7. Media Download

#### 26. Proxy Authenticated Download
- **HTTP Method:** `GET`
- **Endpoint:** `/studio/download`
- **Purpose:** Securely download an image/video file as an attachment with proper headers
- **Authentication:** Bearer token (via Header or Query parameter)
- **Request Body:** None
- **Query Parameters:**
  - `path`: URL-encoded relative or absolute media path
- **Response Structure:** Binary stream (`image/png` or `video/mp4`) with `Content-Disposition: attachment`
- **Error Behavior:** `404 Not Found`, `401 Unauthorized`
- **Frontend Caller:** `getProxyDownloadUrl()` in `src/api/api.ts` (invoked by `ImageLightbox.tsx`, `Library.tsx`, `SocialShareModal.tsx`)
- **Execution:** Synchronous binary download

---

### 3.8. Payments

#### 27. Create Payment Order
- **HTTP Method:** `POST`
- **Endpoint:** `/credits/payment/create-order`
- **Purpose:** Initialize Razorpay payment order for credit purchase
- **Authentication:** Bearer token required
- **Request Body:**
  ```json
  {
    "plan_id": "plan_starter",
    "amount": 100,
    "currency": "INR"
  }
  ```
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "order_id": "order_HkK982jK...",
    "id": "order_HkK982jK...",
    "amount": 19900, // in paisa (199.00 INR)
    "currency": "INR",
    "key_id": "rzp_test_TQbLdeKqtYOisC",
    "transaction_id": "tx_order_123",
    "credits": 100
  }
  ```
- **Error Behavior:** `400 Bad Request`, `401 Unauthorized`
- **Frontend Caller:** `createPaymentOrder()` in `src/api/api.ts` (invoked by `TopupModal.tsx`)
- **Execution:** Synchronous

#### 28. Verify Payment
- **HTTP Method:** `POST`
- **Endpoint:** `/credits/payment/verify-payment`
- **Purpose:** Verify Razorpay HMAC signature on backend and credit user balance
- **Authentication:** Bearer token required
- **Request Body:**
  ```json
  {
    "razorpay_order_id": "order_HkK982jK...",
    "razorpay_payment_id": "pay_HkK9981a...",
    "razorpay_signature": "e81f72b6b0c268846..."
  }
  ```
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "success": true,
    "message": "Successfully added 100 credits!",
    "credits_added": 100,
    "new_balance": 250,
    "transaction_id": "tx_order_123"
  }
  ```
- **Error Behavior:** `400 Bad Request` (Invalid signature verification), `401 Unauthorized`
- **Frontend Caller:** `verifyPayment()` in `src/api/api.ts` (invoked by `TopupModal.tsx`)
- **Execution:** Synchronous

#### 29. Topup Credits (Redirect Mode)
- **HTTP Method:** `POST`
- **Endpoint:** `/credits/topup`
- **Purpose:** Web-redirect fallback checkout initiation
- **Authentication:** Bearer token required
- **Request Body:**
  ```json
  {
    "amount": 100,
    "redirect_url": "https://neurarch.in/settings"
  }
  ```
- **Query Parameters:** None
- **Response Structure:**
  ```json
  {
    "checkout_url": "https://api.razorpay.com/..."
  }
  ```
- **Error Behavior:** `400 Bad Request`, `401 Unauthorized`
- **Frontend Caller:** `topupCredits()` in `src/api/api.ts`
- **Execution:** Synchronous

---

### 3.9. Chat & Conversations

#### 30. Get Available Chat Models
- **HTTP Method:** `GET`
- **Endpoint:** `/chat/models`
- **Purpose:** Retrieve list of conversational models with health status and speed tier
- **Authentication:** Public or Bearer token
- **Request Body:** None
- **Query Parameters:** None
- **Response Structure:** Array of `ProviderModels`:
  ```json
  [
    {
      "provider": "gemini",
      "display_name": "Gemini",
      "is_free": true,
      "is_byok_configured": false,
      "text_models": ["gemini-2.0-flash", "gemini-1.5-pro"],
      "image_models": [],
      "premium_models": ["gemini-1.5-pro"],
      "status": "online",
      "latency_ms": 120,
      "speed_tier": "fast",
      "speed_label": "Fast (~85 tok/s)",
      "collects_data": false,
      "data_policy_notice": null
    }
  ]
  ```
- **Frontend Caller:** `getAvailableModels()` in `src/api/api.ts` (invoked by `Chat.tsx`, `MessageInput.tsx`)

#### 31. Search OpenRouter Catalog
- **HTTP Method:** `GET`
- **Endpoint:** `/chat/models/search`
- **Query Parameters:** `q={query}`
- **Response Structure:** Array of `{ "id": string, "name": string, "context_length": number }`
- **Frontend Caller:** `searchOpenRouterModels()` in `src/api/api.ts` (invoked by `MessageInput.tsx`)

#### 32. Get Conversations List
- **HTTP Method:** `GET`
- **Endpoint:** `/chat/conversations`
- **Query Parameters:**
  - `limit`: Integer (e.g. `50`)
  - `is_archived`: Boolean (optional)
  - `is_starred`: Boolean (optional)
- **Response Structure:** Array of `Conversation` (`{ id, title, user_id, is_starred, is_archived, summary, created_at, updatedAt }`)
- **Frontend Caller:** `getConversations()` & `getRecentConversations()` in `src/api/api.ts` (invoked by `Sidebar.tsx`, `Chat.tsx`)

#### 33. Create Conversation
- **HTTP Method:** `POST`
- **Endpoint:** `/chat/conversations`
- **Request Body:** `{ "title": "New Chat" }`
- **Response Structure:** `Conversation` object
- **Frontend Caller:** `createConversation()` in `src/api/api.ts` (invoked by `Chat.tsx`)

#### 34. Get Conversation Details & Messages
- **HTTP Method:** `GET`
- **Endpoint:** `/chat/conversations/{id}`
- **Response Structure:** `Conversation` object
- **Endpoint:** `/chat/conversations/{id}/messages`
- **Response Structure:** Array of `ApiMessage`:
  ```json
  [
    {
      "id": "msg_123",
      "conversation_id": "conv_456",
      "role": "assistant",
      "content": "Hello! How can I help?",
      "provider": "gemini",
      "model": "gemini-2.0-flash",
      "is_complete": true,
      "images": [],
      "provider_metadata": {
        "usage": {
          "prompt_tokens": 15,
          "completion_tokens": 10,
          "total_tokens": 25
        }
      },
      "created_at": "2026-08-20T10:00:00Z"
    }
  ]
  ```
- **Frontend Caller:** `getConversationDetails()`, `getConversationMessages()` in `src/api/api.ts` (invoked by `Chat.tsx`)

#### 35. Send Message Stream (SSE)
- **HTTP Method:** `POST`
- **Endpoint:** `/chat/conversations/{conversationId}/messages`
- **Purpose:** Post user prompt and receive streaming chunked assistant response
- **Authentication:** Bearer token
- **Request Body:**
  ```json
  {
    "provider": "gemini",
    "model": "gemini-2.0-flash",
    "message": "Write a python script...",
    "stream": true
  }
  ```
- **Response Structure:** Server-Sent Events stream (`text/event-stream`):
  ```
  data: {"content": "Here is "}
  data: {"content": "the script..."}
  data: {"content": "__IMAGE_START__{\"url\":\"/media/res_1.png\"}__IMAGE_END__"}
  data: {"content": "__METADATA_START__{\"usage\":{\"total_tokens\":50}}__METADATA_END__"}
  data: [DONE]
  ```
- **Frontend Caller:** `sendMessageStream()` in `src/api/api.ts` (invoked by `Chat.tsx`)
- **Execution:** Asynchronous streaming

#### 36. Send Temporary / Guest Chat Message Stream
- **HTTP Method:** `POST`
- **Endpoint:** `/chat/temp`
- **Purpose:** Ephemeral streaming chat for unauthenticated guests
- **Authentication:** None (Public)
- **Request Body:**
  ```json
  {
    "messages": [
      { "role": "user", "content": "Hello" }
    ]
  }
  ```
- **Response Structure:** Raw chunked text stream
- **Frontend Caller:** `sendTempChatMessageStream()` in `src/api/api.ts` (invoked by `Chat.tsx`)

#### 37. Manage Conversation (Update, Star, Archive, Delete)
- `PUT /chat/conversations/{id}`: Body `{ "title": "New Title" }`
- `PATCH /chat/conversations/{id}`: Body `{ "title"?, "is_starred"?, "is_archived"? }`
- `POST /chat/conversations/{id}/star`
- `POST /chat/conversations/{id}/unstar`
- `POST /chat/conversations/{id}/archive`
- `POST /chat/conversations/{id}/unarchive`
- `DELETE /chat/conversations/{id}`
- `DELETE /chat/conversations/{id}/messages/{messageId}`

---

### 3.10. User Personal API Keys (BYOK)
- `GET /api-keys`: Fetch user's configured API keys (`ApiKey[]`)
- `POST /api-keys`: Add personal key. Body: `{ "provider": "openai", "api_key": "sk-...", "label": "My Key", "base_url": "https://..." }`
- `DELETE /api-keys/{id}`: Delete key
- `PATCH /api-keys/{id}/activate`: Set key as active for that provider
- `PATCH /api-keys/{id}/toggle`: Enable/disable key

---

### 3.11. MCP (Model Context Protocol) & Documentation
- `GET /mcp-config/info`: Returns `{ sse_url, python_path, server_script_path, api_key, oauth_client_id, oauth_client_secret }`
- `GET /mcp-config/tools`: Returns tools list `{ name, description, schema }`
- `POST /mcp-config/tools/{toolName}/test`: Body `{ "arguments": {} }`
- `GET /docs`: List available documentation documents
- `GET /docs/{id}?version={version}`: Fetch document markdown content

---

## 4. Authentication Flow

### 4.1. End-to-End Sequence Diagram
```
User
  │
  ├─► [Option A: Google Sign-In]
  │     │ Obtain Google ID Token via Google Identity Services (GIS)
  │     ▼
  │   POST /api/v1/auth/google { credential: ID_TOKEN }
  │
  ├─► [Option B: Email + Password]
  │     ▼
  │   POST /api/v1/auth/login { email, password }
  │
  └─► [Option C: Email + OTP Passcode]
        │ 1. POST /api/v1/auth/request-otp { email, purpose: "login" }
        │ 2. User enters 6-digit passcode
        ▼
      POST /api/v1/auth/verify-otp { email, code }
        │
        ▼ (All options return)
  { "access_token": "JWT_TOKEN_STRING" }
        │
        ├─► Store in Local Storage ("access_token")
        ├─► Mark isAuthenticated = true
        ├─► Fetch User Profile (GET /api/v1/auth/users/me)
        │     Store user profile in Local Storage ("user_profile")
        ▼
  Navigate to Home / Workspace
        │
  All subsequent API requests include:
  Authorization: Bearer <access_token>
```

### 4.2. Token Refresh & Expiry
- **Current Frontend Implementation:**
  - The frontend has **no token refresh endpoint** implemented (`UNKNOWN — requires backend/API verification` whether refresh tokens exist on backend).
  - When the access token expires, the backend returns `401 Unauthorized` or `403 Forbidden`.
  - The Axios interceptor (`src/api/api.ts` line 46) intercepts the 401/403, calls `forceLogout()`, removes `access_token` and `user_profile`, dispatches `app:force-logout`, and routes the user back to `/login`.

### 4.3. Browser-Specific Assumptions in Web Auth
1. **Google OAuth Hash Extraction:**
   - In `GoogleAuthButton.tsx`, the web client opens a popup or redirects to Google Accounts with `response_type=id_token` and `redirect_uri=window.location.origin`. Upon return, it extracts `id_token` from `window.location.hash`.
   - **Flutter Replacement:** Flutter cannot rely on window location hash. It must use the official native Google Sign-In plugin (`google_sign_in`), obtain the `idToken` from `GoogleSignInAuthentication.idToken`, and pass it directly to `POST /api/v1/auth/google`.
2. **Local Storage Wiping:**
   - Web uses `localStorage.clear()` and `sessionStorage.clear()`.
   - **Flutter Replacement:** Use `flutter_secure_storage` to persist tokens in iOS Keychain and Android EncryptedSharedPreferences.

---

## 5. Image Generation Flow

### 5.1. Sequence Diagram
```
User (Studio UI)
  │
  ├─► Enters prompt
  ├─► Selects Provider & Model (or chooses "free_queue")
  ├─► Selects Aspect Ratio
  ├─► Uploads Reference Image (optional)
  ├─► Selects Preset (optional)
  ├─► Selects Payment Mode: "credits" (5c), "free_queue", or "own_key"
  │
  ▼
POST /api/v1/studio/generate (Multipart FormData)
  │
  ▼ Backend responds with initial status:
{ "id": "img_123", "status": "pending", ... }
  │
  ├─► Frontend adds record to Gallery with skeleton/spinner
  ├─► Broadcasts "balance-update" DOM event
  │
  ▼ Polling Loop: Every 3 seconds (VITE_STUDIO_POLLING_INTERVAL_SECONDS)
GET /api/v1/studio/status/img_123
  │
  ├───► If status == "pending" | "queued" | "generating" ──► Continue Polling
  │
  └───► If status == "completed" | "failed"
          ├─► Stop Polling
          ├─► Update record in Gallery state with final `image_url`
          ├─► Broadcast "balance-update" to refresh Topbar credit balance
          └─► Auto-scroll gallery slider to newly created media
```

### 5.2. Key Generation Attributes
- **Prompt Handling:** If a preset is selected, user prompt appends/customizes the preset matrix. If user leaves prompt empty on a preset, `preset.id` is sent alone.
- **Reference Image:** Transmitted as a binary file field `reference_image`.
- **Secondary Image:** When a preset has `requires_secondary_image === true` (e.g. Try-On), `secondary_image` and `outfit_image` are appended with binary image data.
- **Payment Modes:**
  1. `credits`: Deducts 5 credits server-side. High-priority dedicated generation.
  2. `free_queue`: Uses system default model (`provider: "local"`, `model: "system_default"`). Free for the first 3 generations/week (checked via `/studio/queue-status`), then costs 2 credits.
  3. `own_key`: Zero platform credits consumed. Backend routes request using user's configured BYOK key.
- **Status Codes:** `pending`, `queued`, `generating`, `completed`, `failed`.
- **Failure Recovery:** If generation fails, user can trigger `POST /studio/retry/{imageId}` with optional `payment_mode` override.

---

## 6. Image Editing

NeurArch features an image transformation suite (`src/components/ImageEditMenu.tsx`, `src/components/ImageExpandModal.tsx`).

### 6.1. Implemented Edit Tasks

| Task Key | Display Name | Backend Task Field | Description | Target Aspect Ratio |
|---|---|---|---|---|
| `expand` | Expand Canvas (Outpaint) | `task: "expand"`, `edit_type: "expand"` | Outpaints canvas up to 2.0x without cropping original subject | Configurable (`16:9`, `9:16`, `1:1`, etc.) |
| `remove_background` | Remove Background (Cutout) | `task: "remove_background"`, `edit_type: "remove_background"` | Isolates foreground subject with clean transparent backdrop | Source or `1:1` |
| `upscale` | AI Upscale & Enhance | `task: "upscale"`, `edit_type: "upscale"` | 4K super-resolution enhancement, denoising, sharpening | Source or `1:1` |
| `remix` | Remix with Custom Prompt | `task: "remix"`, `edit_type: "remix"` | Re-synthesizes using source image as reference and new prompt | Source or `1:1` |

### 6.2. Interactive Outpaint / Expand Details (`ImageExpandModal.tsx`)
1. **Interactive Canvas Scale:** Multiplier between `1.0x` and `2.0x` (strict 200% ceiling to prevent model breakdown).
2. **Placement Alignment:** `center`, `left`, `right`, `top`, `bottom`.
3. **Canvas Compositing:**
   - In web, an HTML5 `<canvas>` draws the uncropped source image centered/aligned within an expanded transparent canvas of the target ratio.
   - The composite image is exported as `File` (`expandedFile`) and transmitted as `reference_image` to `POST /studio/generate`.
4. **Outpaint Prompt Construction:**
   ```
   "Outpaint and seamlessly expand canvas around original uncropped image (16:9, 1.4x area). [customPrompt]. Context: [sourcePrompt]"
   ```
5. **Credit Handling:** Standard image generation cost (5 credits or BYOK).

---

## 7. Video

> **Video generation IS currently implemented in the frontend.**

### 7.1. Video Studio Implementation
Located in `src/pages/ImageStudio.tsx` and `src/api/api.ts`:
- **UI Entry Point:** Studio header toggle button switching between `Image` and `Video`.
- **Supported Video Modes:**
  1. *Text to Video:* Scene synthesis from text description.
  2. *Animate Image (Image to Video):* User uploads starting frame (`reference_image`) to animate into video.
- **Video Parameters:**
  - **Durations:** `5` seconds or `10` seconds.
  - **Aspect Ratios:** `16:9` (Landscape), `9:16` (Shorts/Reels), `1:1` (Square), `4:3` (Classic).
  - **Payment Modes:** `credits` (Dynamic pricing) or `own_key`.
- **Dynamic Pricing (`GET /studio/video/cost`):**
  - Query parameters: `model`, `provider`, `duration_seconds`.
  - Returns: `{ "credit_cost": 10 }`.
- **Video Generation Flow:**
  - `POST /studio/video/generate` with multipart `FormData`.
  - Polls `GET /studio/video/status/{videoId}` every 3 seconds until status is `completed` or `failed`.
  - Video gallery fetched from `GET /studio/video/gallery`.
  - Video deletion via `DELETE /studio/video/{videoId}`.
- **Video Player / Lightbox (`ImageLightbox.tsx`):**
  - Renders looping `<video>` with controls and native download.

---

## 8. Preset System

### 8.1. Data Source & Structure
- **Origin:** Strictly fetched dynamically from `GET /api/v1/studio/presets`.
- **TypeScript Data Structure (`src/api/api.ts` line 864):**
  ```typescript
  export type StudioPreset = {
    id: string;
    title: string;
    version: string;
    category: string;
    prompt?: string;
    image_url: string;
    thumbnail_url?: string | null;
    before_image_url?: string | null;
    description: string;
    requires_secondary_image?: boolean;
    main_image_label?: string;
    secondary_image_label?: string;
    preset_type?: string; // "standard" | "tryon" | "clothes_tryon" | "dual_image" | "dual"
  };
  ```

### 8.2. Dual-Image / Virtual Try-On Detection
In `ImageStudio.tsx` (lines 646–655), a preset is recognized as dual-image if:
- `preset.requires_secondary_image === true`, OR
- `preset.preset_type` is `"tryon" | "clothes_tryon" | "dual_image" | "dual"`, OR
- Preset title/category/description matches try-on keywords.

When active, the Studio UI exposes two distinct image upload slots:
- Slot 1: `main_image_label` (e.g. "Model / Person Photo") -> sent as `reference_image`.
- Slot 2: `secondary_image_label` (e.g. "Garment / Outfit Image") -> sent as `secondary_image` and `outfit_image`.

### 8.3. How Presets Are Sent to the Backend
```
formData.append("preset_id", preset.id);
if (customPrompt) formData.append("prompt", customPrompt);
if (refImage) formData.append("reference_image", refImage);
if (secImage) {
  formData.append("secondary_image", secImage);
  formData.append("outfit_image", secImage);
}
```

---

## 9. Credits

### 9.1. Credit Retrieval & Display
- **Balance Endpoint:** `GET /api/v1/credits/balance` returns `{ "balance": number }`.
- **Profile Endpoint:** `GET /api/v1/auth/users/me` returns `UserProfile` containing `credits: number`.
- **Display Locations:**
  - `Topbar.tsx`: Electric fuel gauge with animated liquid fill level and low-balance warnings (< 10 credits).
  - `ImageStudio.tsx`: Generate button displays exact cost badge (`5 Credits`, `10 Credits`, `Free`, or `BYOK`).
  - `Settings.tsx`: Displayed in Account Profile card.

### 9.2. Generation Costs
- **Image Generation (Instant):** Fixed at **5 credits**.
- **Image Generation (Queue):** Free for first 3 weekly generations (`/studio/queue-status`), then **2 credits**.
- **Video Generation:** Dynamic via `GET /studio/video/cost` (defaults to **10 credits**).
- **Personal Key (BYOK):** **0 credits** consumed.
- **Credit Deductions:** Managed entirely on the backend during job creation. The frontend never calculates or modifies balances directly.

### 9.3. Insufficient Credits & Failure Handling
- **Insufficient Credits:** Backend returns 400 Bad Request with error detail. The UI prompts the user to open `TopupModal`.
- **Cancellation Refund Rule:** When canceling a generation in progress (`queued`, `pending`, `generating`), premium credit charges are **non-refundable** (explicitly confirmed in `ConfirmModal.tsx` line 1286).
- **Post-Failure:** Failed generations can be re-run via `POST /studio/retry/{imageId}` without double billing if backend recognizes retry status.

---

## 10. Payments

### 10.1. Current Web Integration (Razorpay Checkout)
1. **Flow:**
   - User opens `TopupModal.tsx`.
   - Frontend calls `GET /api/v1/credits/plans` to fetch packages.
   - User selects plan -> Frontend calls `POST /api/v1/credits/payment/create-order` with `{ plan_id, amount, currency }`.
   - Backend returns Razorpay `order_id`, `amount` (in paisa), `currency`, and `key_id`.
   - Web frontend dynamically loads `https://checkout.razorpay.com/v1/checkout.js` and opens the Razorpay modal.
   - Razorpay returns `{ razorpay_payment_id, razorpay_order_id, razorpay_signature }`.
   - Frontend calls `POST /api/v1/credits/payment/verify-payment` to verify HMAC signature on server.
   - On success, frontend dispatches `balance-update` and calls `refreshProfile()`.

### 10.2. CRITICAL MOBILE APP STORE COMPLIANCE WARNING
> [!CAUTION]
> **DO NOT USE RAZORPAY FOR IN-APP DIGITAL CREDITS ON MOBILE!**
> 
> Under **Apple App Store Review Guideline 3.1.1** and **Google Play Payments Policy**, digital goods consumed inside the mobile application (including AI credits used to generate images and videos) **MUST** use Apple In-App Purchase (StoreKit) and Google Play Billing.
> 
> Deploying the existing Razorpay checkout inside an iOS or Android app will result in immediate app rejection or account suspension.
> 
> **Architecture Requirement for Mobile:**
> - iOS: StoreKit 2 (using `in_app_purchase` Flutter package).
> - Android: Google Play In-App Billing (using `in_app_purchase` Flutter package).
> - Backend Requirement: The backend must add new receipt validation endpoints:
>   - `POST /api/v1/credits/apple/verify-receipt`
>   - `POST /api/v1/credits/google/verify-purchase`
> - Web may continue using Razorpay.

---

## 11. Media & Storage

### 11.1. URLs & Resolving
- Media returned from the backend may be relative (e.g. `/media/images/123.png`) or absolute (e.g. `https://storage.googleapis.com/...`).
- **Resolver Function (`src/api/api.ts` line 680):**
  ```typescript
  export function resolveImagePath(path: string): string {
    if (!path) return "";
    if (path.startsWith("http") || path.startsWith("blob:") || path.startsWith("data:")) return path;
    const base = getApiBaseUrl().replace(/\/+$/, "");
    const cleanPath = path.startsWith("/") ? path : `/${path}`;
    return `${base}${cleanPath}`;
  }
  ```

### 11.2. Download Proxy
- Direct downloads of cloud storage URLs often trigger browser navigation or CORS issues.
- Frontend uses proxy download endpoint:
  ```
  GET /api/v1/studio/download?path={encodedPath}
  ```
  with `Authorization: Bearer <token>` attached.

### 11.3. Caching & Expiration
- Image URLs in the database do not appear to use temporary pre-signed query strings (no expiring AWS/GCP signed parameters in paths observed).
- Thumbnails are prioritized when available (`thumbnail_url` or `reference_image_thumbnail_url`).

---

## 12. Library / History

### 12.1. Operations
- **Retrieval:** `GET /api/v1/studio/gallery?limit=300&offset=0`. Completed items (`status === "completed" && Boolean(image_url)`) are shown.
- **Client-Side Filtering (`Library.tsx` lines 100–130):**
  - Real-time search query matching against prompt, model name, and provider.
  - Aspect ratio filter buttons (`All`, `1:1`, `16:9`, `9:16`, `4:3`, `3:4`, `2:3`, `3:2`).
  - Provider filter dropdown (dynamically populated from images).
  - Sort direction: `newest` vs `oldest`.
- **Infinite Scroll:** Loads initial 24 items, increments by 20 items using IntersectionObserver.
- **Item Actions:**
  - Copy prompt text to clipboard.
  - Transform Image (triggers `ImageEditMenu`).
  - Social Share (triggers `SocialShareModal`).
  - Download image via proxy.
  - Delete image via `ConfirmModal` (`DELETE /studio/{id}`).
  - Fullscreen Lightbox viewer (`ImageLightbox.tsx`).

---

## 13. UI / Design System

### 13.1. Color Tokens
| Token Name | Hex Value / CSS Var | Purpose |
|---|---|---|
| `background` | `#0E0E0F` | Root app background |
| `sidebar` | `#121213` | Sidebar drawer background |
| `surface` | `#1A1A1C` | Cards, chat bubbles, dialogs |
| `elevated` | `#202124` | Input bars, dropdowns, popovers |
| `primary` | `rgb(217 255 0)` (`#D9FF00`) | Neural Lime accent, CTA buttons, active pills |
| `primaryHover` | `rgb(199 240 0)` (`#C7F000`) | Hover state for primary buttons |
| `textPrimary` | `#E8ECD5` | Headings and high-contrast body text |
| `textSecondary` | `#A1A1AA` | Subheadings, secondary details, captions |
| `textMuted` | `#71717A` | Placeholders, timestamps, borders |
| `border` | `#2A2A2D` | Surface boundaries and dividers |
| `userBubble` | `rgb(var(--color-primary) / 0.12)` | User message bubble background |

### 13.2. Dynamic Accent Themes (`useTheme.ts`)
Users can choose accent colors in Settings:
1. Neural Lime: `#D9FF00` (Default)
2. Cyber Pink: `#FF00FF`
3. Electric Blue: `#00E0FF`
4. Vapor Orange: `#FF8A00`
5. Ghost White: `#FFFFFF`
6. Crimson Red: `#FF3D00`
7. Toxic Purple: `#9D00FF`

### 13.3. Typography
- **Headlines / Titles:** `"Space Grotesk"`, sans-serif (Weights: Bold 700, Black 900)
- **Body / Interface:** `"Inter"`, sans-serif (Weights: Regular 400, Medium 500, Semi-Bold 600)
- **Code / Monospace:** System monospace (`SFMono-Regular, Menlo, Monaco, Consolas`)

### 13.4. Reusable Components to Model in Flutter
- `Topbar` -> `PreferredSizeWidget` / `AppBar` with liquid fuel level indicator.
- `Sidebar` -> `Drawer` with collapsible sections (Chats, Starred, Archived, Studio, Library, Settings).
- `MessageBubble` -> Bubble widget supporting Markdown, code snippet copy, and inline image carousels.
- `MessageInput` -> Sticky bottom bar with adaptive single/multi-line layout and model picker bottom sheet.
- `TopupModal` -> Modal bottom sheet with credit plan cards and StoreKit purchase trigger.
- `ImageLightbox` -> Fullscreen hero page with interactive zoom (`InteractiveViewer`), before/after slider, and video player.
- `BeforeAfterSlider` -> Custom split-clip gesture widget comparing source and rendered imagery.
- `ImageExpandModal` -> Canvas outpainting frame preview with scale multiplier slider.

---

## 14. User Flows

### Flow 1: New User Onboarding & First Generation
1. User opens mobile app.
2. If unauthenticated, app opens `Chat.tsx` in Guest/Incognito mode or presents `LoginScreen`.
3. User taps "Continue with Google" -> Native Google Sign-In sheet displays.
4. User authenticates -> Native token sent to `POST /auth/google` -> Backend returns JWT.
5. Token stored in Keychain / EncryptedSharedPreferences.
6. User navigated to Studio -> Selects preset or writes prompt -> Taps Generate -> Image synthesizes.

### Flow 2: Image Synthesis & Polling
1. User enters text prompt, selects aspect ratio `16:9`, and chooses `credits`.
2. (Optional) User uploads face photo as Reference Image.
3. User taps `Generate 5 Credits`.
4. Mobile client sends multipart `POST /studio/generate`.
5. Mobile client receives job response with `id` and status `pending`.
6. UI displays shimmer skeleton at top of gallery.
7. Background timer polls `GET /studio/status/{id}` every 3 seconds.
8. Status returns `completed` with `image_url`.
9. Skeleton replaces with high-res image. User credit balance updates.

### Flow 3: Image Outpainting & Expansion
1. User views an image in Library or Studio Lightbox.
2. User taps `Transform Image` -> chooses `Expand Canvas (Outpaint)`.
3. `ImageExpandModal` opens displaying image inside interactive dashed canvas.
4. User selects target aspect ratio `16:9` and sets expansion slider to `1.5x`.
5. User enters optional scenery description (e.g. "sunset ocean backdrop").
6. Canvas frame composites expanded boundary and dispatches `POST /studio/generate` with `task: "expand"`.
7. Polling updates and displays expanded image.

### Flow 4: Credit Refueling
1. User credit balance drops below 5 credits.
2. Generate button or Topbar shows low credits warning.
3. User taps Fuel Gauge -> Credit purchase sheet opens.
4. User selects "100 Credits (₹199 / $2.99)".
5. Mobile client initiates in-app purchase.
6. App validates receipt with backend -> Credits balance updates instantly.

---

## 15. Mobile Compatibility

| Web Browser Feature | Web Implementation | Flutter Mobile Replacement |
|---|---|---|
| `localStorage` | Web LocalStorage API | `flutter_secure_storage` (for JWT) & `shared_preferences` (for UI settings) |
| OAuth Redirection | Popup / `window.location.hash` | `google_sign_in` native iOS & Android SDK |
| Razorpay Web SDK | `<script src="checkout.js">` | Apple StoreKit 2 & Google Play Billing via `in_app_purchase` |
| Image Outpaint Canvas | HTML5 `<canvas>` & `toBlob()` | Dart `ui.PictureRecorder` + `Canvas.drawImageRect` -> `toByteData(format: ImageByteFormat.png)` |
| SSE Streaming | `ReadableStream` & `fetch` | `dio` stream or `http.Client` with `response.stream.transform(utf8.decoder)` |
| Image Download | Anchor `<a download>` & Blob | `dio.download` + `path_provider` + `gal` / `image_gallery_saver` |
| Social Sharing | `navigator.share` / Web URLs | `share_plus` plugin with local image file attachment |
| File Selection | `<input type="file">` | `image_picker` (Camera & Gallery) |
| Code Execution | Web iframe & Pyodide WASM | Sandboxed `webview_flutter` or native syntax highlight viewer |
| App Keep-Alive | `visibilitychange` & `pageshow` | `WidgetsBindingObserver.didChangeAppLifecycleState` |

---

## 16. Backend Dependency Map

```
                ┌──────────────────────────────────┐
                │        Flutter Mobile App        │
                └─────────────────┬────────────────┘
                                  │ HTTPS (/api/v1)
                                  ▼
                ┌──────────────────────────────────┐
                │         NeurArch Backend         │
                │        (FastAPI / Python)        │
                └───────┬─────────┬─────────┬──────┘
                        │         │         │
          ┌─────────────┘         │         └──────────────┐
          ▼                       ▼                        ▼
┌──────────────────┐    ┌──────────────────┐    ┌──────────────────┐
│   Auth & DB      │    │ Generative AI    │    │ Storage & Billing│
├──────────────────┤    ├──────────────────┤    ├──────────────────┤
│ PostgreSQL / ORM │    │ OpenRouter       │    │ Cloud Storage    │
│ JWT Validation   │    │ Google Gemini    │    │ Razorpay (Web)   │
│ Passcode Service │    │ Anthropic Claude │    │ In-App (Mobile)* │
│ Rate Limit Queue │    │ Flux / SD / Luma │    │ Media Proxy CDN  │
└──────────────────┘    └──────────────────┘    └──────────────────┘
```
*\* Note: Backend must add receipt validation endpoint for mobile StoreKit / Google Play purchases.*

---

## 17. Mobile API Readiness

| Feature | Existing API | Mobile-Ready | Changes Needed |
|---|---|---|---|
| **Authentication** | `POST /auth/login`, `POST /auth/register`, `POST /auth/request-otp`, `POST /auth/verify-otp`, `POST /auth/google` | **YES** | Ready as-is. Flutter can use Google ID Token directly. |
| **User Profile** | `GET /auth/users/me`, `PUT /auth/profile`, `POST /auth/avatar` | **YES** | Ready as-is. Multipart upload supported. |
| **Credits Balance** | `GET /credits/balance`, `GET /credits/plans`, `GET /credits/transactions` | **YES** | Ready as-is. |
| **Presets** | `GET /studio/presets` | **YES** | Ready as-is. Clean JSON structures. |
| **Image Generation**| `POST /studio/generate`, `GET /studio/status/{id}`, `POST /studio/retry/{id}` | **YES** | Ready as-is. Multipart upload supported. |
| **Image Editing** | `POST /studio/generate` (with `task` & `edit_type`) | **YES** | Ready as-is. Outpaint canvas generated on device. |
| **Video Generation**| `GET /studio/video/models`, `GET /studio/video/cost`, `POST /studio/video/generate`, `GET /studio/video/status/{id}` | **YES** | Ready as-is. |
| **Gallery / History**| `GET /studio/gallery`, `DELETE /studio/{id}`, `GET /studio/video/gallery`, `DELETE /studio/video/{id}` | **YES** | Ready as-is. |
| **Chat & Streaming**| `POST /chat/conversations/{id}/messages` (SSE) | **YES** | Ready as-is. Consume standard SSE chunks. |
| **Payments** | `POST /credits/payment/create-order`, `POST /credits/payment/verify-payment` | **NO (Web only)** | **Backend must implement Apple StoreKit & Google Play receipt validation endpoints.** |

---

## 18. Known Gaps

### 18.1. Backend Changes Required
1. **In-App Purchase Verification Endpoints:**
   - Apple App Store receipt validation: `POST /api/v1/credits/apple/verify-purchase`
   - Google Play Store purchase token validation: `POST /api/v1/credits/google/verify-purchase`
2. **Server-Sent Events (SSE) Ping/Heartbeat:**
   - Long generations during streaming chat need standard SSE keep-alive comments (`: ping`) to prevent mobile OS network timeouts.
3. **Token Refresh Mechanism:**
   - Currently, token expiry returns 401 and forces re-login. A dedicated `POST /auth/refresh` would provide a smoother mobile experience (`UNKNOWN — requires backend/API verification` if refresh endpoint already exists).

### 18.2. Mobile-Only Implementation (Client Side)
1. **Secure Storage:** Storing access token in Keychain / EncryptedSharedPreferences.
2. **Push Notifications:** Setup FCM/APNS for notifying users when video or queue generations complete in background.
3. **Local Canvas Outpainting:** Implement Dart `Canvas` rendering to generate the composite outpaint PNG frame.
4. **Offline Cache:** Cache preset list and recent gallery thumbnails locally for instant cold starts.

---

## 19. Recommended Flutter Integration

### 19.1. Architecture & Packages
- **State Management:** Riverpod (`flutter_riverpod`) or Bloc (`flutter_bloc`) for predictable state trees and dependency injection.
- **Networking:** `dio` for REST calls, multipart uploads, and download progress tracking.
- **SSE Streaming:** `dio` stream or standard `http.Client` with `StreamTransformer` to parse `data: {...}` lines.
- **Secure Storage:** `flutter_secure_storage` for JWT access token.
- **In-App Purchases:** `in_app_purchase` for official StoreKit & Google Play billing.
- **Media Viewing & Cache:** `cached_network_image` for fast, memory-efficient image rendering with shimmer placeholders.
- **Video Player:** `video_player` + `chewie` for video studio preview and looping lightbox playback.
- **Image Picker:** `image_picker` for selecting reference photos and avatar uploads.

### 19.2. Navigation Structure
- Bottom Navigation Bar with 4 primary destinations:
  1. **Chat:** Conversational AI stream with model selector sheet.
  2. **Studio:** Toggleable Image & Video generative canvas with options drawer.
  3. **Library:** Filterable gallery of completed images and videos.
  4. **Settings:** Profile, BYOK API keys, themes, and credit balance.

---

## 20. Important Implementation Notes

### MOBILE IMPLEMENTATION NOTES

1. **Authentication Token Persistence:**
   - Store the access token securely. Inject the `Authorization: Bearer <token>` header on every request using a Dio interceptor.
   - On 401/403 responses, clear the token and immediately push the Login route.

2. **Server-Sent Events Parsing:**
   - The message streaming endpoint emits lines starting with `data: `.
   - Always strip the `data: ` prefix before parsing JSON.
   - Stop reading when the stream emits `data: [DONE]`.
   - Mid-stream content may include `__IMAGE_START__{"url":"..."}__IMAGE_END__` and `__METADATA_START__{...}__METADATA_END__`. Strip these markers from the message text bubble and render them as native image widgets or token counters.

3. **Image & Video Polling:**
   - Job creation endpoints (`/studio/generate`, `/studio/video/generate`) return immediately with status `pending`.
   - Poll status endpoints (`/studio/status/{id}`, `/studio/video/status/{id}`) every **3 seconds**.
   - Terminal states are `completed` and `failed`. Once reached, cancel the timer and trigger a balance update.

4. **Multi-Reference Image Uploads:**
   - For virtual try-on presets, transmit both `reference_image` and `secondary_image` (with duplicate `outfit_image`) as separate multipart file entries in the same POST request.

5. **StoreKit & Google Play Compliance:**
   - Under no circumstances should the mobile app load the web Razorpay checkout sheet. All credit purchases on mobile must go through Apple In-App Purchase and Google Play Billing.

6. **Canvas Outpainting:**
   - Keep canvas expansions between `1.0x` and `2.0x`. Never crop the original image; pad transparent borders around the original uncropped image and transmit as PNG.

7. **Server Sleep / Cold-Start Tolerance:**
   - Implement an exponential backoff retry policy (3 retries: 1.2s, 2.5s, 4.5s) on HTTP status codes 502, 503, and 504 to transparently handle backend cloud container spin-ups.
