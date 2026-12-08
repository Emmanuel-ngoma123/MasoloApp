# Spécification de Sécurité Firestore — MasoloApp

## 1. Invariants de Données (Eight Pillars)
1. **Default-Deny Catch-All**: Tout chemin non explicitement autorisé dans `firestore.rules` est refusé (`allow read, write: if false;`).
2. **Séparation PII (Split Collection)**:
   - `/users/{userId}/public/profile` ne contient aucune donnée PII (`email`, `phoneE164`) et n'est lisible en mode `get` que si `privacyProfile != 'nobody'` ou si le demandeur est propriétaire/admin. Aucune requête `list` non bornée n'est autorisée.
   - `/users/{userId}/private/account` contient l'e-mail, le numéro E.164 et les paramètres de sécurité; accessible uniquement au propriétaire (`request.auth.uid == userId && request.auth.token.email_verified == true`) ou à un administrateur vérifié.
3. **Intégrité d'Identité & Anti-Escalade**:
   - `uid` dans le payload doit toujours égaler `request.auth.uid` à la création et rester immuable à la mise à jour.
   - Aucun champ `role` ou `isAdmin` n'est accepté côté client dans les profils utilisateurs; `isAdmin()` vérifie exclusivement `/admins/$(request.auth.uid)` ou l'e-mail bootstrap vérifié (`email_verified == true`).
4. **Validation Stricte & Bornes**:
   - Tous les identifiants (`userId`, `deviceId`, `eventId`) valident `^[a-zA-Z0-9_\-]+$` et `<= 128` caractères.
   - Tous les champs `string` sont bornés par `.size()`.
   - Création: `hasAll(...) && hasOnly(...)`. Mise à jour: branches d'actions explicites avec `affectedKeys().hasOnly(...)`.
5. **Verrouillage d'État Terminal & Immuabilité**:
   - `devices/{deviceId}` avec `status == 'revoked'` ne peut plus être réactivé par le client.
   - `securityEvents/{eventId}` est en écriture unique (`create` uniquement, jamais `update` ni `delete` côté utilisateur).
6. **Intégrité Temporelle**:
   - `createdAt == request.time` à la création et immuable ensuite; `updatedAt == request.time` à la création et mise à jour.

## 2. Les « Dirty Dozen » — 12 Payloads Malveillants devant retourner PERMISSION_DENIED
1. **Unauthenticated Write**: Écriture sur `/users/u1/private/account` sans `request.auth`.
2. **Unverified Email Bypass**: Création sur `/users/u1/public/profile` avec `request.auth.token.email_verified == false`.
3. **Cross-Tenant PII Read**: Lecture `get` sur `/users/victim/private/account` par `attacker`.
4. **UID Spoofing**: Création sur `/users/u1/private/account` avec `uid: "victim"`.
5. **Shadow Field / Privilege Escalation**: Création sur `/users/u1/public/profile` incluant un champ fantôme `isAdmin: true`.
6. **Admin Email Spoof**: Lecture admin sur `/admins/a1` avec `email: "tangoemmanuel09@gmail.com"` mais `email_verified: false`.
7. **ID Poisoning**: Création sur `/users/u1/devices/bad$id!!with/slash` dépassant l'expression régulière.
8. **Denial of Wallet Oversized String**: Création sur `/users/u1/public/profile` avec `bio` > 180 caractères.
9. **Client Timestamp Tampering**: Création sur `/users/u1/devices/dev1` avec `createdAt` différent de `request.time`.
10. **Immutable Field Mutation**: Mise à jour sur `/users/u1/private/account` modifiant `createdAt` ou `uid`.
11. **Terminal State Revival**: Mise à jour sur `/users/u1/devices/dev1` passant `status` de `'revoked'` à `'active'`.
12. **Audit Log Tampering**: Mise à jour ou suppression sur `/users/u1/securityEvents/ev1` par un utilisateur non-admin.
