import { useContext } from "react";
import { type Action, actions, keysFor, keysLabel } from "../shared/keys";
import { Modal } from "./dialogs";
import { KeysContext } from "./shortcut";

const sections: { title: string; note?: string; actions: Action[] }[] = [
  {
    title: "Rating",
    note: "Pressed again, a rating key clears that rating. With Shift, it rates and moves to the next photo.",
    actions: ["pick", "great", "reject", "clear"],
  },
  {
    title: "Group",
    note: "Alt acts on the group, measured against this frame, and only rates frames not yet rated. With Shift, it then moves to the next group.",
    actions: ["pickOnly", "greatOnly", "rejectGroup", "clearGroup"],
  },
  {
    title: "Selecting",
    note: "In the grid, Ctrl-click adds or removes a photo and Shift-click selects the run up to it. Rating keys and the editor then act on every selected photo. Escape or moving clears the selection.",
    actions: ["selectAll"],
  },
  {
    title: "Moving",
    actions: [
      "previous",
      "next",
      "up",
      "down",
      "previousGroup",
      "nextGroup",
      "first",
      "last",
    ],
  },
  {
    title: "Views",
    note: "Pressed again, a view key returns to the view before. Enter goes from the grid to compare, when the photo has a group, and to the photo; Escape goes back.",
    actions: [
      "grid",
      "compare",
      "loupe",
      "deeper",
      "back",
      "info",
      "largerPhotos",
      "smallerPhotos",
    ],
  },
  {
    title: "Looking",
    note: "Before only changes what you see. Turning the edit off is saved, and exports use it.",
    actions: [
      "beforeAfter",
      "raw",
      "clipping",
      "editOnOff",
      "zoomHere",
      "zoomGroup",
      "zoomReset",
      "zoomFit",
      "zoomActual",
      "play",
    ],
  },
  {
    title: "Editing",
    note: "D opens the editor on the selected photos. In it, Enter saves, Escape cancels and B shows before and after and S turns on spot removal. Rotating and flipping work in the grid and the photo view too, on the selected photos, and Ctrl+Z undoes them. Copying takes the tone and the spots of this photo; pasting sets them on every selected photo and leaves their crop, straightening, rotation and flip.",
    actions: [
      "edit",
      "rotateLeft",
      "rotateRight",
      "flip",
      "removeSpots",
      "copyEdit",
      "pasteEdit",
      "exportOnce",
    ],
  },
  {
    title: "Location",
    note: "In the Info panel, this sets the place shown for photos without a location.",
    actions: ["usePlace"],
  },
  { title: "History", actions: ["undo", "redo"] },
];

export function KeysHelp({ onClose }: { onClose: () => void }) {
  const bindings = useContext(KeysContext);
  return (
    <Modal title="Keys" onClose={onClose}>
      <div className="keys-help">
        {sections.map((section) => (
          <section key={section.title}>
            <h3 className="keys-topic">{section.title}</h3>
            {section.note && <p className="keys-note quiet">{section.note}</p>}
            <table className="keys-table">
              <tbody>
                {section.actions.map((action) => (
                  <tr key={action}>
                    <td>{actions[action].label}</td>
                    <td>
                      <kbd>{keysLabel(keysFor(bindings, action))}</kbd>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        ))}
      </div>
      <div className="actions">
        <button type="button" className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Modal>
  );
}
