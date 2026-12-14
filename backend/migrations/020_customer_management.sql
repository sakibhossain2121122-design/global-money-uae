
ALTER TABLE customers
 ADD COLUMN created_by uuid REFERENCES customers(id),
 ADD COLUMN customer_care_name text;
