update public.kaufpunkte_catalog as c set title=v.title,description=v.description from (values
('nick-petrol','Nickfarbe · Neon-Türkis','Leuchtendes Türkis mit passendem Kontrast auf hellen und farbigen Flächen.'),
('nick-fir','Nickfarbe · Leuchtlimette','Frisches, leuchtendes Limettengrün mit passendem Kontrast auf hellen und farbigen Flächen.'),
('nick-plum','Nickfarbe · Neon-Pink','Leuchtendes Pink mit passendem Kontrast auf hellen und farbigen Flächen.')
) as v(sku,title,description) where c.sku=v.sku;