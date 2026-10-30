import { Finder } from "../../trash/Finder";
import { SectionHeader } from "../SectionHeader";

/** Admin > Corbeille (v1.12, F73) : même Finder que l'app, modifiable (créer, renommer, glisser-déposer…). */
export function TrashAdmin() {
  return (
    <div className="flex h-full flex-col" data-testid="trash-admin-section">
      <SectionHeader
        title="Corbeille"
        subtitle="Dossiers, documents texte et fichiers visibles dans la Corbeille du Dock. Glissez un élément sur un dossier pour le déplacer ; déposez des fichiers pour les importer."
      />
      <div className="mx-6 mb-6 min-h-[380px] flex-1 overflow-hidden rounded-[10px] shadow-[inset_0_0_0_0.5px_rgb(255_255_255/0.1)]">
        <Finder editable unified={false} />
      </div>
    </div>
  );
}
