import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'

const resources = {
  fr: {
    translation: {
      nav: {
        login: 'Se connecter',
        register: "S'inscrire",
        logout: 'Se déconnecter',
        projects: 'Mes projets',
      },
      home: {
        badge: 'PLATEFORME DE GESTION DE SECRETS · ÉQUIPES & PROJETS',
        titleLine1: 'Vos secrets,',
        titleLine2: 'enfin maîtrisés.',
        subtitle:
          "Centralisez, chiffrez et partagez les identifiants de vos projets par rôle et par environnement — avec un journal d'audit complet, sans jamais exposer une valeur en clair.",
        createAccount: 'Créer un compte',
        marquee: {
          item1: 'Partage de secrets par équipe et par projet',
          item2: 'Historique complet des accès',
          item3: 'Permissions par rôle (admin, dev, lecture seule)',
          item4: 'Environnements séparés : dev / staging / prod',
          item5: 'Chiffrement AES-256-GCM',
          item6: 'Rotation et expiration des clés',
        },
      },
      auth: {
        backToHome: "Retour à l'accueil",
        tabLogin: 'Connexion',
        tabRegister: 'Inscription',
        brandText:
          "Centralisez, chiffrez et contrôlez l'accès aux secrets de vos projets — par environnement, par rôle, avec un journal d'audit complet.",
        feature1: 'Chiffrement AES-256-GCM en base',
        feature2: 'Accès par rôle : Admin, Développeur, Lecteur',
        feature3: "Journal d'audit non modifiable",
      },
      register: {
        title: 'Créer votre compte',
        subtitle: 'Inscrivez-vous pour commencer à gérer vos secrets',
        name: 'Nom',
        namePlaceholder: 'Votre nom',
        email: 'Adresse e-mail',
        password: 'Mot de passe',
        passwordPlaceholder: '12 caractères minimum',
        confirmPassword: 'Confirmer le mot de passe',
        confirmPlaceholder: 'Retapez votre mot de passe',
        submit: 'Créer mon compte',
        submitting: 'Création...',
        haveAccount: 'Déjà un compte ?',
        loginLink: 'Se connecter',
        errorMinLength: 'Le mot de passe doit contenir au moins 12 caractères.',
        errorMismatch: 'Les mots de passe ne correspondent pas.',
        errorGeneric: "Une erreur est survenue lors de l'inscription.",
      },
      login: {
        title: 'Content de vous revoir',
        subtitle: 'Connectez-vous pour accéder à vos projets',
        email: 'Adresse e-mail',
        password: 'Mot de passe',
        forgotPassword: 'Mot de passe oublié ?',
        submit: 'Déverrouiller',
        submitting: 'Connexion...',
        noAccount: 'Pas encore de compte ?',
        registerLink: "S'inscrire",
        errorGeneric: 'Identifiants invalides.',
      },
      sidebar: {
        label: 'Navigation principale',
        openMenu: 'Ouvrir le menu',
        closeMenu: 'Fermer le menu',
        collapse: 'Réduire le menu',
        expand: 'Agrandir le menu',
        projects: 'Projets',
      },
      projects: {
        title: 'Vos projets',
        subtitle: 'Tous les projets où vous avez un rôle, tous secrets confondus.',
        createButton: 'Créer un projet',
        loading: 'Chargement des projets...',
        errorLoad: 'Impossible de charger vos projets.',
        emptyTitle: "Vous n'avez encore aucun projet",
        emptyText: 'Créez votre premier projet pour commencer à y stocker des secrets.',
        roles: { ADMIN: 'ADMIN', DEVELOPPEUR: 'DÉVELOPPEUR', LECTEUR: 'LECTEUR' },
        create: {
          title: 'Créer un projet',
          subtitle: 'Vous en serez automatiquement administrateur.',
          name: 'Nom du projet',
          namePlaceholder: 'Ex. API Paiement',
          submit: 'Créer',
          submitting: 'Création...',
          cancel: 'Annuler',
          success: 'Le projet « {{nom}} » a été créé.',
          errorRequired: 'Le nom du projet est obligatoire.',
          errorTooLong: 'Le nom du projet est trop long (160 caractères maximum).',
          errorGeneric: 'Une erreur est survenue lors de la création du projet.',
        },
      },
    },
  },
  en: {
    translation: {
      nav: {
        login: 'Log in',
        register: 'Sign up',
        logout: 'Log out',
        projects: 'My projects',
      },
      home: {
        badge: 'SECRETS MANAGEMENT PLATFORM · TEAMS & PROJECTS',
        titleLine1: 'Your secrets,',
        titleLine2: 'finally under control.',
        subtitle:
          "Centralize, encrypt and share your projects' credentials by role and environment — with a full audit log, never exposing a value in plain text.",
        createAccount: 'Create an account',
        marquee: {
          item1: 'Secret sharing by team and by project',
          item2: 'Full access history',
          item3: 'Role-based permissions (admin, dev, read-only)',
          item4: 'Separate environments: dev / staging / prod',
          item5: 'AES-256-GCM encryption',
          item6: 'Key rotation and expiration',
        },
      },
      auth: {
        backToHome: 'Back to home',
        tabLogin: 'Log in',
        tabRegister: 'Sign up',
        brandText:
          "Centralize, encrypt and control access to your projects' secrets — by environment, by role, with a full audit log.",
        feature1: 'AES-256-GCM encryption at rest',
        feature2: 'Role-based access: Admin, Developer, Reader',
        feature3: 'Immutable audit log',
      },
      register: {
        title: 'Create your account',
        subtitle: 'Sign up to start managing your secrets',
        name: 'Name',
        namePlaceholder: 'Your name',
        email: 'Email address',
        password: 'Password',
        passwordPlaceholder: 'At least 12 characters',
        confirmPassword: 'Confirm password',
        confirmPlaceholder: 'Re-type your password',
        submit: 'Create my account',
        submitting: 'Creating...',
        haveAccount: 'Already have an account?',
        loginLink: 'Log in',
        errorMinLength: 'Password must be at least 12 characters long.',
        errorMismatch: 'Passwords do not match.',
        errorGeneric: 'An error occurred during registration.',
      },
      login: {
        title: 'Welcome back',
        subtitle: 'Log in to access your projects',
        email: 'Email address',
        password: 'Password',
        forgotPassword: 'Forgot password?',
        submit: 'Unlock',
        submitting: 'Logging in...',
        noAccount: "Don't have an account?",
        registerLink: 'Sign up',
        errorGeneric: 'Invalid credentials.',
      },
      sidebar: {
        label: 'Main navigation',
        openMenu: 'Open menu',
        closeMenu: 'Close menu',
        collapse: 'Collapse menu',
        expand: 'Expand menu',
        projects: 'Projects',
      },
      projects: {
        title: 'Your projects',
        subtitle: 'All the projects where you have a role, across all secrets.',
        createButton: 'Create a project',
        loading: 'Loading projects...',
        errorLoad: 'Unable to load your projects.',
        emptyTitle: "You don't have any project yet",
        emptyText: 'Create your first project to start storing secrets in it.',
        roles: { ADMIN: 'ADMIN', DEVELOPPEUR: 'DEVELOPER', LECTEUR: 'READER' },
        create: {
          title: 'Create a project',
          subtitle: 'You will automatically be its administrator.',
          name: 'Project name',
          namePlaceholder: 'e.g. Payment API',
          submit: 'Create',
          submitting: 'Creating...',
          cancel: 'Cancel',
          success: 'The project "{{nom}}" has been created.',
          errorRequired: 'The project name is required.',
          errorTooLong: 'The project name is too long (160 characters max).',
          errorGeneric: 'An error occurred while creating the project.',
        },
      },
    },
  },
}

const STORAGE_KEY = 'cryptex-lang'

i18n.use(initReactI18next).init({
  resources,
  lng: localStorage.getItem(STORAGE_KEY) || 'fr',
  fallbackLng: 'fr',
  interpolation: { escapeValue: false },
})

i18n.on('languageChanged', (lng) => {
  localStorage.setItem(STORAGE_KEY, lng)
})

export default i18n