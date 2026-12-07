// Abonnement payant suspendu : quand VITE_SUBSCRIPTION_SUSPENDED vaut "true" au build,
// tout utilisateur connecté accède à l'application et à la génération sans contrôle
// d'abonnement ni de quota. Sans cette variable, le comportement habituel s'applique.
export const SUBSCRIPTION_SUSPENDED = import.meta.env.VITE_SUBSCRIPTION_SUSPENDED === 'true';
