type Props = {
  name: string;
  icon?: string | null;
};

/**
 * Nombre de una categoría con su emoji delante, si tiene. El emoji es `aria-hidden`: un
 * lector de pantalla diría "hamburguesa Comida", y el nombre ya lo dice todo.
 */
export default function CategoryLabel({ name, icon }: Props) {
  return (
    <>
      {icon && (
        <span aria-hidden="true" className="mr-1.5">
          {icon}
        </span>
      )}
      {name}
    </>
  );
}
