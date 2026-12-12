import { Link } from 'react-router-dom';

function AccountButton() {
  return (
    <div className="accountButton shrink-0">
      <Link to="/profile" aria-label="Profile">
        <div className="flex justify-center items-center hover:cursor-pointer p-1.5 md:p-2 md:m-2">
          <div className="w-8 h-8 md:w-12 md:h-12 rounded-full bg-[#c8bfa7] overflow-hidden flex items-center justify-center shrink-0">
            <img
              src="/circle-user-regular-full.svg"
              className="w-full h-full object-cover block invert scale-125"
              alt="User icon"
            />
          </div>
        </div>
      </Link>
    </div>
  );
}

export default AccountButton;