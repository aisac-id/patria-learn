import { ButtonLink } from "@patria/platform-kit/parts/button";
import { Row } from "@patria/platform-kit/parts/row";
import { Text } from "@patria/platform-kit/parts/text";

/** Under a list that shows its first steps: how much of it that is, and the next step. Nothing when all of it fits in one. */
export function More({ shown, found, perStep, href }: { shown: number; found: number; perStep: number; href: string }) {
  if (found <= perStep) return null;
  return (
    <Row>
      {shown < found && <ButtonLink href={href}>{`Show ${Math.min(perStep, found - shown)} more`}</ButtonLink>}
      <Text size="sm" tone="muted">{`Showing ${shown} of ${found}`}</Text>
    </Row>
  );
}
