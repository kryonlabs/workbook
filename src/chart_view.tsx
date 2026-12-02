import * as NativeBox from "kryon/box";
import * as NativeImage from "kryon/image";
import { Color } from "kryon/drawing_props";
import { Session } from "kryon/session";
import { Box } from "kryon/tsx/box";
import { Image } from "kryon/tsx/image";

// Native chart rendering supplies the cached texture and clipped source.
export function DrawEmbeddedChart(session: Session, image: NativeImage.Props, border: Color): void {
    <Image session={session} props={image}/>;
    <Box session={session} props={nativeInit<NativeBox.Props>({key: image.key + u64(1), bounds: image.bounds, border: border})}/>;
}
