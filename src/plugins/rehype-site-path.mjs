import { visit } from "unist-util-visit";
import { withBasePath, withDirectoryRoute } from "../utils/with-base-path.mjs";

export default function rehypeSitePath({ base, directoryRoutes }) {
    return (tree) => {
        visit(tree, "element", ({ properties }) => {
            for (const key of ["href", "src", "poster", "dataFullSrc"]) {
                if (typeof properties[key] === "string") {
                    properties[key] = key === "href"
                        ? withDirectoryRoute(properties[key], base, directoryRoutes)
                        : withBasePath(properties[key], base);
                }
            }
        });
    };
}
