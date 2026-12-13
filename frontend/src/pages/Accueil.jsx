export default function Accueil() {
  return (
    <div className="hero min-h-screen bg-base-200">
      <div className="hero-content text-center">
        <div className="max-w-md">
          <h1 className="text-5xl font-bold">🔐 Cryptex</h1>
          <p className="py-6">
            Gérez les secrets de vos projets en toute sécurité :
            chiffrés, partagés par rôle et tracés.
          </p>
          <div className="flex gap-3 justify-center">
            <button className="btn btn-primary">Se connecter</button>
            <button className="btn btn-outline">S'inscrire</button>
          </div>
        </div>
      </div>
    </div>
  )
}